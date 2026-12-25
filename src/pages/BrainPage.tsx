import { BrainWorkspaceContent } from '../components/BrainDrawer';

export default function BrainPage() {
  return (
    <div className="brain-route-page">
      <div className="brain-route-inner">
        <BrainWorkspaceContent mode="page" />
      </div>
    </div>
  );
}
