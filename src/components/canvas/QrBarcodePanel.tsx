import { useMemo, useState } from 'react';
import { Barcode, Plus, QrCode } from 'lucide-react';
import {
  generateBarcodeSvg,
  generateQrCodeSvg,
  type QrPayloadMode,
} from '../../utils/qrBarcode';
import { useSharedBrandKit } from '../../utils/brandKitStore';

interface QrBarcodePanelProps {
  onInsertVectorLayer: (dataUrl: string, label: string, width: number, height: number) => void;
}

export function QrBarcodePanel({ onInsertVectorLayer }: QrBarcodePanelProps) {
  const { activeKit } = useSharedBrandKit();
  const [kind, setKind] = useState<'qr' | 'barcode'>('qr');
  const [qrMode, setQrMode] = useState<QrPayloadMode>('url');
  const [qrValue, setQrValue] = useState('https://studio.gleedwave.ai');
  const [wifiSsid, setWifiSsid] = useState('Gleedwave-Studio');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiSecurity, setWifiSecurity] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [emailTo, setEmailTo] = useState('hello@gleedwave.ai');
  const [emailSubject, setEmailSubject] = useState('Studio Collaboration');
  const [barcodeValue, setBarcodeValue] = useState('GLEEDWAVE-2026');
  const [fgColor, setFgColor] = useState('#0f172a');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [transparentBg, setTransparentBg] = useState(false);

  const generated = useMemo(() => {
    if (kind === 'barcode') {
      return generateBarcodeSvg(barcodeValue, fgColor, bgColor, transparentBg);
    }
    return generateQrCodeSvg({
      mode: qrMode,
      value: qrValue,
      wifiSsid,
      wifiPassword,
      wifiSecurity,
      emailTo,
      emailSubject,
      fgColor,
      bgColor,
      transparentBg,
    });
  }, [
    kind,
    qrMode,
    qrValue,
    wifiSsid,
    wifiPassword,
    wifiSecurity,
    emailTo,
    emailSubject,
    barcodeValue,
    fgColor,
    bgColor,
    transparentBg,
  ]);

  const brandSwatches = useMemo(() => {
    if (!activeKit) return ['#0f172a', '#2563eb', '#38bdf8', '#ffffff'];
    return [
      activeKit.colors.primary,
      activeKit.colors.secondary,
      activeKit.colors.accent,
      '#0f172a',
      '#ffffff',
    ];
  }, [activeKit]);

  return (
    <div id="canvas-qr-barcode-panel" className="cnv-qr-card">
      <div className="cnv-qr-head">
        <span className="cnv-qr-title">
          {kind === 'qr' ? <QrCode size={13} /> : <Barcode size={13} />}
          <span>QR Code &amp; Barcode SVG</span>
        </span>
        <div className="cnv-qr-mode-switch">
          <button
            id="canvas-qr-tab-btn"
            type="button"
            className={`cnv-filter-pill ${kind === 'qr' ? 'active' : ''}`}
            onClick={() => setKind('qr')}
          >
            QR
          </button>
          <button
            id="canvas-barcode-tab-btn"
            type="button"
            className={`cnv-filter-pill ${kind === 'barcode' ? 'active' : ''}`}
            onClick={() => setKind('barcode')}
          >
            Barcode
          </button>
        </div>
      </div>

      {kind === 'qr' ? (
        <>
          <div className="cnv-pill-row">
            {(
              [
                ['url', 'URL'],
                ['text', 'Text'],
                ['wifi', 'Wi-Fi'],
                ['email', 'Email'],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                id={`canvas-qr-mode-${m}`}
                type="button"
                className={`cnv-filter-pill ${qrMode === m ? 'active' : ''}`}
                onClick={() => setQrMode(m)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(qrMode === 'url' || qrMode === 'text') && (
            <input
              id="canvas-qr-value-input"
              type="text"
              className="cnv-qr-input"
              value={qrValue}
              placeholder={qrMode === 'url' ? 'https://studio.gleedwave.ai' : 'Enter text…'}
              onChange={(e) => setQrValue(e.target.value)}
            />
          )}

          {qrMode === 'wifi' && (
            <div className="cnv-qr-fields">
              <input
                type="text"
                className="cnv-qr-input"
                value={wifiSsid}
                placeholder="Wi-Fi Network (SSID)"
                onChange={(e) => setWifiSsid(e.target.value)}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6 }}>
                <input
                  type="text"
                  className="cnv-qr-input"
                  value={wifiPassword}
                  placeholder="Password"
                  onChange={(e) => setWifiPassword(e.target.value)}
                />
                <select
                  className="cnv-mini-select"
                  value={wifiSecurity}
                  onChange={(e) =>
                    setWifiSecurity(e.target.value as 'WPA' | 'WEP' | 'nopass')
                  }
                >
                  <option value="WPA">WPA/WPA2</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Open</option>
                </select>
              </div>
            </div>
          )}

          {qrMode === 'email' && (
            <div className="cnv-qr-fields">
              <input
                type="email"
                className="cnv-qr-input"
                value={emailTo}
                placeholder="recipient@example.com"
                onChange={(e) => setEmailTo(e.target.value)}
              />
              <input
                type="text"
                className="cnv-qr-input"
                value={emailSubject}
                placeholder="Subject"
                onChange={(e) => setEmailSubject(e.target.value)}
              />
            </div>
          )}
        </>
      ) : (
        <input
          id="canvas-barcode-value-input"
          type="text"
          className="cnv-qr-input mono"
          value={barcodeValue}
          placeholder="GLEEDWAVE-2026"
          onChange={(e) => setBarcodeValue(e.target.value)}
        />
      )}

      {/* Color controls + one-click Active Brand Kit swatches */}
      <div className="cnv-qr-colors-row">
        <label className="cnv-qr-color-chip" title="Foreground color">
          <input
            type="color"
            value={fgColor}
            onChange={(e) => setFgColor(e.target.value)}
            aria-label="QR foreground color"
          />
          <span>Ink</span>
        </label>
        <label className="cnv-qr-color-chip" title="Background color">
          <input
            type="color"
            value={bgColor}
            disabled={transparentBg}
            onChange={(e) => setBgColor(e.target.value)}
            aria-label="QR background color"
          />
          <span>BG</span>
        </label>
        <label className="cnv-qr-check">
          <input
            type="checkbox"
            checked={transparentBg}
            onChange={(e) => setTransparentBg(e.target.checked)}
          />
          <span>Clear BG</span>
        </label>
      </div>

      <div className="cnv-qr-brand-row" title="One-click Active Brand Kit ink color">
        <span className="cnv-qr-brand-lbl">Brand:</span>
        {brandSwatches.map((hex, idx) => (
          <button
            key={`${hex}-${idx}`}
            type="button"
            className={`cnv-qr-swatch ${fgColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
            style={{ background: hex }}
            onClick={() => setFgColor(hex)}
            aria-label={`Use brand swatch ${hex}`}
          />
        ))}
      </div>

      {/* Live crisp SVG preview */}
      <div className="cnv-qr-preview">
        <img
          id="canvas-qr-preview-img"
          src={generated.dataUrl}
          alt={generated.label}
          className="cnv-qr-preview-img"
        />
      </div>

      <button
        id="canvas-insert-qr-btn"
        type="button"
        className="cnv-load-more-btn"
        onClick={() =>
          onInsertVectorLayer(
            generated.dataUrl,
            generated.label,
            generated.width,
            generated.height,
          )
        }
      >
        <Plus size={13} /> Insert {kind === 'qr' ? 'QR Code' : 'Barcode'} SVG
      </button>
    </div>
  );
}
