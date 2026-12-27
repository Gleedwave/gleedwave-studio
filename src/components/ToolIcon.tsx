import {
  Scissors,
  Box,
  LayoutTemplate,
  PenTool,
  Image,
  AudioWaveform,
  Code2,
  Globe,
  Sparkles,
} from 'lucide-react';

interface ToolIconProps {
  toolId: string;
  size?: number;
  color?: string;
}

export function ToolIcon({ toolId, size = 17, color }: ToolIconProps) {
  switch (toolId) {
    case 'cut':
      return <Scissors size={size} color={color} />;
    case 'stage':
      return <Box size={size} color={color} />;
    case 'canvas':
      return <LayoutTemplate size={size} color={color} />;
    case 'board':
      return <PenTool size={size} color={color} />;
    case 'photo':
      return <Image size={size} color={color} />;
    case 'audio':
      return <AudioWaveform size={size} color={color} />;
    case 'web':
      return <Globe size={size} color={color} />;
    case 'code':
      return <Code2 size={size} color={color} />;
    default:
      return <Sparkles size={size} color={color} />;
  }
}
