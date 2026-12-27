import type { NavigateFunction } from 'react-router-dom';
import { STUDIO_TOOLS } from '../data/studioTools';
import {
  createProjectId,
  saveProject,
  type StudioProjectSummary,
} from './projectStore';
import { getActiveBrainContext, type ActiveBrainContext } from './brainStore';
import {
  createBlankCanvasDocument,
  createDocumentFromPrompt,
  createDocumentFromUploadedAsset,
} from '../components/canvas/promptStarter';
import { ingestImageFile } from '../components/canvas/canvasStorage';
import type { CanvasDocument } from '../components/canvas/types';

export type StudioToolId = 'canvas' | 'cut' | 'photo' | 'stage' | 'board' | 'audio' | 'web' | 'code';

export interface InferredToolRoute {
  toolId: StudioToolId;
  label: string;
  category: string;
  path: string;
  reason: string;
}

export interface StudioHandoffState {
  studioStarter?: 'social-post' | 'quick-video' | 'retouch' | 'mockup' | 'prompt' | 'upload';
  studioPrompt?: string;
  studioFile?: File;
  brainContext?: ActiveBrainContext | null;
}

export function getProjectRoute(project: StudioProjectSummary): string {
  if (project.toolId === 'canvas') {
    return `/design/edit/${encodeURIComponent(project.id)}`;
  }
  const tool = STUDIO_TOOLS.find((t) => t.id === project.toolId);
  return `${tool?.path ?? '/'}?project=${encodeURIComponent(project.id)}`;
}

export function inferToolFromPrompt(rawPrompt: string): InferredToolRoute {
  const lower = rawPrompt.trim().toLowerCase();

  if (
    /\b(website|landing page|homepage|saas site|portfolio site|web builder|storefront|ecommerce site|web template)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'web',
      label: 'Web',
      category: 'Website',
      path: '/web',
      reason: 'Website templates & AI builder',
    };
  }

  if (
    /\b(video|cut|trim|clip|reel|shorts|footage|timeline|mp4|webm|montage|trailer|vlog|subtitles?|caption video|edit a video)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'cut',
      label: 'Cut',
      category: 'Video',
      path: '/cut',
      reason: 'Video editing & timeline',
    };
  }

  if (
    /\b(photo|retouch|enhance|filter|crop|color grade|grading|portrait|exposure|contrast|raw|image edit|sharpen|denoise|blemish|lighting fix)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'photo',
      label: 'Photo',
      category: 'Image',
      path: '/photo',
      reason: 'Photo retouch & grading',
    };
  }

  if (
    /\b(3d|mockup|scene|webgl|three\.?js|mesh|sculpture|product spin|orbit|lighting rig|stage|material|torus|monolith|render)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'stage',
      label: 'Stage',
      category: '3D',
      path: '/stage',
      reason: '3D viewport & lighting',
    };
  }

  if (
    /\b(whiteboard|diagram|flowchart|flow chart|mind ?map|sketch|wireframe|architecture|sticky notes?|brainstorm|system map|excalidraw|board)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'board',
      label: 'Board',
      category: 'Whiteboard',
      path: '/board',
      reason: 'Infinite whiteboard & diagramming',
    };
  }

  if (
    /\b(audio|podcast|waveform|sound|voiceover|voice over|wav|mp3|mix track|music trim)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'audio',
      label: 'Audio',
      category: 'Sound',
      path: '/audio',
      reason: 'Waveform audio trimmer',
    };
  }

  if (
    /\b(code|html|css|javascript|sandbox|live preview|interactive widget|web prototype)\b/.test(
      lower,
    )
  ) {
    return {
      toolId: 'code',
      label: 'Code',
      category: 'Sandbox',
      path: '/code',
      reason: 'Live HTML/CSS/JS sandbox',
    };
  }

  return {
    toolId: 'canvas',
    label: 'Design',
    category: 'Layout',
    path: '/design',
    reason: 'Visual layout & social design',
  };
}

function summarizeCanvasDoc(doc: CanvasDocument): string {
  const first = doc.pages[0];
  if (!first) return 'Design';
  return `${first.width}×${first.height} · ${doc.pages.length} ${doc.pages.length === 1 ? 'page' : 'pages'}`;
}

export async function launchPromptInStudio(
  rawPrompt: string,
  navigate: NavigateFunction,
): Promise<InferredToolRoute> {
  const prompt = rawPrompt.trim();
  const route = inferToolFromPrompt(prompt);
  const brainContext = getActiveBrainContext();

  if (route.toolId === 'canvas') {
    const { title, document } = createDocumentFromPrompt(
      prompt || 'Studio Social Post',
      brainContext ?? undefined,
    );
    const projectId = createProjectId('canvas');
    await saveProject<CanvasDocument>({
      id: projectId,
      toolId: 'canvas',
      name: title,
      updatedAt: Date.now(),
      schemaVersion: 2,
      summary: summarizeCanvasDoc(document),
      data: document,
    });
    const state: StudioHandoffState = {
      studioStarter: 'prompt',
      studioPrompt: prompt,
      brainContext,
    };
    navigate(`/design/edit/${encodeURIComponent(projectId)}`, { state });
    return route;
  }

  const state: StudioHandoffState = {
    studioStarter: 'prompt',
    studioPrompt: prompt,
    brainContext,
  };
  navigate(route.path, { state });
  return route;
}

export async function launchUploadedFileInStudio(
  file: File,
  promptHint: string,
  navigate: NavigateFunction,
): Promise<StudioToolId> {
  const lowerName = file.name.toLowerCase();
  const lowerPrompt = promptHint.trim().toLowerCase();
  const brainContext = getActiveBrainContext();

  if (
    file.type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(lowerName)
  ) {
    navigate('/cut', {
      state: {
        studioStarter: 'upload',
        studioFile: file,
        studioPrompt: promptHint.trim() || undefined,
        brainContext,
      } satisfies StudioHandoffState,
    });
    return 'cut';
  }

  if (
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(lowerName)
  ) {
    navigate('/audio', {
      state: {
        studioStarter: 'upload',
        studioFile: file,
        studioPrompt: promptHint.trim() || undefined,
        brainContext,
      } satisfies StudioHandoffState,
    });
    return 'audio';
  }

  const wantsCanvas =
    /\.svg$/i.test(lowerName) ||
    /\b(canvas|design|post|poster|thumbnail|deck|slide|banner|card|flyer)\b/.test(
      lowerPrompt,
    );

  if (wantsCanvas) {
    const asset = await ingestImageFile(file, 'upload');
    const doc = createDocumentFromUploadedAsset(asset);
    const projectId = createProjectId('canvas');
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Design';
    await saveProject<CanvasDocument>({
      id: projectId,
      toolId: 'canvas',
      name: baseName,
      updatedAt: Date.now(),
      schemaVersion: 2,
      summary: summarizeCanvasDoc(doc),
      data: doc,
    });
    navigate(`/design/edit/${encodeURIComponent(projectId)}`, {
      state: {
        studioStarter: 'upload',
        studioPrompt: promptHint.trim() || undefined,
        brainContext,
      } satisfies StudioHandoffState,
    });
    return 'canvas';
  }

  navigate('/photo', {
    state: {
      studioStarter: 'upload',
      studioFile: file,
      studioPrompt: promptHint.trim() || undefined,
      brainContext,
    } satisfies StudioHandoffState,
  });
  return 'photo';
}

export async function launchNewProjectInTool(
  toolId: StudioToolId,
  navigate: NavigateFunction,
): Promise<void> {
  const brainContext = getActiveBrainContext();
  if (toolId === 'canvas') {
    const doc = createBlankCanvasDocument(1080, 1080, 'Page 1');
    const projectId = createProjectId('canvas');
    await saveProject<CanvasDocument>({
      id: projectId,
      toolId: 'canvas',
      name: 'Untitled Design',
      updatedAt: Date.now(),
      schemaVersion: 2,
      summary: summarizeCanvasDoc(doc),
      data: doc,
    });
    navigate(`/design/edit/${encodeURIComponent(projectId)}`);
    return;
  }

  const newId = createProjectId(toolId);
  navigate(`/${toolId}?project=${encodeURIComponent(newId)}`, {
    state: { brainContext } satisfies StudioHandoffState,
  });
}
