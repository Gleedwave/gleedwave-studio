//! Headless Gleedwave Code binary & bundle inspector WASM module.
//!
//! Built on the wasm-safe `craft-anything-formats`, `craft-anything-analysis`, and
//! `craft-anything-evidence` crates (MIT OR Apache-2.0). Pure and synchronous:
//! zero JS glue, zero DOM/network/filesystem imports, 100% COOP/COEP-safe.

use craft_anything_analysis::js_inventory::sniff_kind;
use craft_anything_analysis::native;
use craft_anything_evidence::{Confidence, sha256_hex};
use craft_anything_formats::{entropy, parse_binary};
use serde::Serialize;
use serde_json::Value;
use std::alloc::{Layout, alloc as rust_alloc, dealloc as rust_dealloc};
use std::cell::RefCell;

thread_local! {
    static LAST_RESULT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FactRow {
    label: String,
    value: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HexRow {
    offset: String,
    hex: String,
    ascii: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InspectionReport {
    engine: &'static str,
    file_name: String,
    detected_kind: String,
    summary: String,
    confidence: &'static str,
    size_bytes: usize,
    size_label: String,
    sha256: String,
    entropy_bits_per_byte: f64,
    facts: Vec<FactRow>,
    limitations: Vec<String>,
    native_details: Option<Value>,
    hex_preview: Vec<HexRow>,
}

#[unsafe(no_mangle)]
pub extern "C" fn engine_version() -> u32 {
    1
}

#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let size = len.max(1);
    match Layout::from_size_align(size, 1) {
        Ok(layout) => unsafe { rust_alloc(layout) },
        Err(_) => core::ptr::null_mut(),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() {
        return;
    }
    let size = len.max(1);
    if let Ok(layout) = Layout::from_size_align(size, 1) {
        unsafe { rust_dealloc(ptr, layout) };
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn last_result_len() -> usize {
    LAST_RESULT.with(|buf| buf.borrow().len())
}

#[unsafe(no_mangle)]
pub extern "C" fn inspect_file(
    name_ptr: *const u8,
    name_len: usize,
    data_ptr: *const u8,
    data_len: usize,
) -> *const u8 {
    let file_name = if name_ptr.is_null() || name_len == 0 {
        "untitled.bin".to_string()
    } else {
        let slice = unsafe { core::slice::from_raw_parts(name_ptr, name_len) };
        String::from_utf8_lossy(slice).into_owned()
    };

    let bytes: &[u8] = if data_ptr.is_null() || data_len == 0 {
        &[]
    } else {
        unsafe { core::slice::from_raw_parts(data_ptr, data_len) }
    };

    let report = run_inspection(&file_name, bytes);
    let json = serde_json::to_vec(&report).unwrap_or_else(|_| b"{}".to_vec());

    LAST_RESULT.with(|cell| {
        let mut guard = cell.borrow_mut();
        *guard = json;
        guard.as_ptr()
    })
}

fn run_inspection(file_name: &str, bytes: &[u8]) -> InspectionReport {
    let sha256 = sha256_hex(bytes);
    let size_label = size_text(bytes.len());
    let sample = &bytes[..bytes.len().min(4 * 1024 * 1024)];
    let ent = entropy(sample);
    let detected_kind = sniff_kind(bytes, file_name).to_string();
    let hex_preview = build_hex_preview(bytes, 256);

    let mut base_facts = vec![
        FactRow {
            label: "Size".into(),
            value: size_label.clone(),
        },
        FactRow {
            label: "SHA-256".into(),
            value: sha256.clone(),
        },
        FactRow {
            label: "Entropy (first 4 MB)".into(),
            value: format!("{ent:.2} bits/byte"),
        },
    ];

    if let Ok(bin) = parse_binary(bytes) {
        let report = native::triage(&bin, bytes, file_name);
        let field = |k: &str| report.result.get(k).and_then(Value::as_str).map(str::to_string);
        let mut facts = Vec::new();
        for (label, key) in [
            ("Format", "format_name"),
            ("Runs on", "operating_system"),
            ("Kind", "kind"),
            ("Architecture", "architecture"),
            ("Entry point", "entry_point"),
        ] {
            if let Some(v) = field(key) {
                facts.push(FactRow {
                    label: label.into(),
                    value: v,
                });
            }
        }
        if let Some(stripped) = report.result.get("stripped").and_then(Value::as_bool) {
            facts.push(FactRow {
                label: "Symbols stripped".into(),
                value: if stripped { "Yes" } else { "No" }.into(),
            });
        }
        facts.append(&mut base_facts);

        return InspectionReport {
            engine: "gleedwave-code-inspector-wasm",
            file_name: file_name.to_string(),
            detected_kind,
            summary: report.summary,
            confidence: confidence_label(report.confidence),
            size_bytes: bytes.len(),
            size_label,
            sha256,
            entropy_bits_per_byte: (f64::from(ent) * 100.0).round() / 100.0,
            facts,
            limitations: report.limitations.into_iter().map(|l| l.message).collect(),
            native_details: Some(report.result),
            hex_preview,
        };
    }

    let (what, note) = describe_kind(&detected_kind);
    base_facts.insert(
        0,
        FactRow {
            label: "Detected format".into(),
            value: detected_kind.clone(),
        },
    );

    let confidence = if matches!(detected_kind.as_str(), "text" | "binary") {
        Confidence::Inferred
    } else {
        Confidence::Observed
    };

    InspectionReport {
        engine: "gleedwave-code-inspector-wasm",
        file_name: file_name.to_string(),
        detected_kind,
        summary: format!("{file_name} looks like {what}. {note}"),
        confidence: confidence_label(confidence),
        size_bytes: bytes.len(),
        size_label,
        sha256,
        entropy_bits_per_byte: (f64::from(ent) * 100.0).round() / 100.0,
        facts: base_facts,
        limitations: vec![
            "Analyzed strictly client-side in Gleedwave Code WASM from magic bytes, entropy, and file structure.".into(),
        ],
        native_details: None,
        hex_preview,
    }
}

fn confidence_label(c: Confidence) -> &'static str {
    match c {
        Confidence::Observed => "observed",
        Confidence::Derived => "derived",
        Confidence::Inferred => "inferred",
    }
}

fn describe_kind(kind: &str) -> (&'static str, &'static str) {
    match kind {
        "wasm" => (
            "a WebAssembly module",
            "Inspect its magic header, SHA-256 hash, entropy, and byte layout below.",
        ),
        "dex" => ("an Android DEX bytecode file", "Analyzed via magic header and entropy."),
        "apk" => ("an Android APK package", "ZIP-based container detected from header bytes."),
        "ipa" => ("an iOS IPA package", "ZIP-based app bundle detected."),
        "jar" => ("a Java Archive (JAR)", "ZIP-based JVM archive detected."),
        "java-class" => ("a compiled JVM class file", "CAFEBABE bytecode header detected."),
        "zip" => ("a ZIP archive", "Compressed container detected from PK signature."),
        "asar" => ("an Electron app.asar archive", "Header matches Electron ASAR layout."),
        "native-addon" => ("a Node.js native add-on", "Shared library binary format."),
        "javascript" | "typescript" => (
            "JavaScript or TypeScript source",
            "Edit and run directly in Gleedwave Code's Monaco Web sandbox.",
        ),
        "source-map" => ("a JavaScript source map", "JSON source-map structure detected."),
        "gzip" => ("gzip-compressed data", "RFC 1952 gzip header detected (1F 8B)."),
        "sqlite" => ("an SQLite 3 database", "SQLite format 3 header signature detected."),
        "png" | "jpeg" | "gif" | "svg" => (
            "an image asset",
            "Open in Gleedwave Photo or Design for visual editing.",
        ),
        "pdf" => ("a PDF document", "PDF header signature detected."),
        "json" | "html" | "css" | "xml" | "text" => (
            "structured source / text",
            "Edit or preview directly in Gleedwave Code's Monaco editor.",
        ),
        _ => (
            "unclassified binary data",
            "Review entropy and the hex dump below to inspect payload structure.",
        ),
    }
}

fn build_hex_preview(bytes: &[u8], max_bytes: usize) -> Vec<HexRow> {
    let slice = &bytes[..bytes.len().min(max_bytes)];
    slice
        .chunks(16)
        .enumerate()
        .map(|(row_idx, chunk)| {
            let offset = format!("{:08x}", row_idx * 16);
            let mut hex = String::with_capacity(48);
            let mut ascii = String::with_capacity(16);
            for (i, b) in chunk.iter().enumerate() {
                if i > 0 {
                    hex.push(' ');
                }
                if i == 8 {
                    hex.push(' ');
                }
                use core::fmt::Write as _;
                let _ = write!(&mut hex, "{b:02x}");
                ascii.push(if (0x20..=0x7e).contains(b) {
                    *b as char
                } else {
                    '.'
                });
            }
            HexRow { offset, hex, ascii }
        })
        .collect()
}

fn size_text(n: usize) -> String {
    const UNITS: [&str; 4] = ["KiB", "MiB", "GiB", "TiB"];
    if n < 1024 {
        return format!("{n} bytes");
    }
    let mut v = n as f64 / 1024.0;
    let mut unit = UNITS[0];
    for u in UNITS.iter().skip(1) {
        if v < 1024.0 {
            break;
        }
        v /= 1024.0;
        unit = u;
    }
    format!("{v:.1} {unit} ({n} bytes)")
}
