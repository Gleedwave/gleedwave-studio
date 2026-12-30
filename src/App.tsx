import { lazy, Suspense } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useParams,
} from 'react-router-dom';
import { StudioLayout } from './components/StudioLayout';
import { RouteLoading } from './components/RouteLoading';
import StudioHome from './pages/StudioHome';

const CutPage = lazy(() => import('./pages/CutPage'));
const CutV2Page = lazy(() => import('./pages/CutV2Page'));
const StagePage = lazy(() => import('./pages/StagePage'));
const CanvasHomePage = lazy(() => import('./pages/CanvasHomePage'));
const CanvasPage = lazy(() => import('./pages/CanvasPage'));
const BoardPage = lazy(() => import('./pages/BoardPage'));
const PhotoPage = lazy(() => import('./pages/PhotoPage'));
const AudioPage = lazy(() => import('./pages/AudioPage'));
const WebPage = lazy(() => import('./pages/WebPage'));
const CodePage = lazy(() => import('./pages/CodePage'));
const BrainPage = lazy(() => import('./pages/BrainPage'));
const ShowcasePage = lazy(() => import('./pages/ShowcasePage'));
const BrandKitPage = lazy(() => import('./pages/BrandKitPage'));
const UtilitiesPage = lazy(() => import('./pages/UtilitiesPage'));

function LegacyCanvasRedirect({ to }: { to: string }) {
  const { projectId } = useParams<{ projectId?: string }>();
  const location = useLocation();
  const target = projectId ? `${to}/${encodeURIComponent(projectId)}` : to;
  return (
    <Navigate
      to={`${target}${location.search}${location.hash}`}
      state={location.state}
      replace
    />
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="cut"
          element={
            <Suspense fallback={<RouteLoading />}>
              <CutV2Page />
            </Suspense>
          }
        />
        <Route path="cut-v2" element={<Navigate to="/cut" replace />} />
        <Route
          path="cut-legacy"
          element={
            <Suspense fallback={<RouteLoading />}>
              <CutPage />
            </Suspense>
          }
        />
        <Route
          path="audio"
          element={
            <Suspense fallback={<RouteLoading />}>
              <AudioPage />
            </Suspense>
          }
        />
        <Route
          path="web"
          element={
            <Suspense fallback={<RouteLoading />}>
              <WebPage />
            </Suspense>
          }
        />
        <Route
          path="board"
          element={
            <Suspense fallback={<RouteLoading />}>
              <BoardPage />
            </Suspense>
          }
        />
        <Route index element={<StudioHome />} />
        <Route element={<StudioLayout />}>
          <Route
            path="brain"
            element={
              <Suspense fallback={<RouteLoading />}>
                <BrainPage />
              </Suspense>
            }
          />
          <Route
            path="showcase"
            element={
              <Suspense fallback={<RouteLoading />}>
                <ShowcasePage />
              </Suspense>
            }
          />
          <Route
            path="brand-kit"
            element={
              <Suspense fallback={<RouteLoading />}>
                <BrandKitPage />
              </Suspense>
            }
          />
          <Route
            path="utilities"
            element={
              <Suspense fallback={<RouteLoading />}>
                <UtilitiesPage />
              </Suspense>
            }
          />
          <Route
            path="stage"
            element={
              <Suspense fallback={<RouteLoading />}>
                <StagePage />
              </Suspense>
            }
          />
          <Route
            path="design"
            element={
              <Suspense fallback={<RouteLoading />}>
                <CanvasHomePage />
              </Suspense>
            }
          />
          <Route
            path="design/edit"
            element={
              <Suspense fallback={<RouteLoading />}>
                <CanvasPage />
              </Suspense>
            }
          />
          <Route
            path="design/edit/:projectId"
            element={
              <Suspense fallback={<RouteLoading />}>
                <CanvasPage />
              </Suspense>
            }
          />
          <Route path="canvas" element={<LegacyCanvasRedirect to="/design" />} />
          <Route path="canvas/edit" element={<LegacyCanvasRedirect to="/design/edit" />} />
          <Route
            path="canvas/edit/:projectId"
            element={<LegacyCanvasRedirect to="/design/edit" />}
          />
          <Route
            path="photo"
            element={
              <Suspense fallback={<RouteLoading />}>
                <PhotoPage />
              </Suspense>
            }
          />
          <Route
            path="code"
            element={
              <Suspense fallback={<RouteLoading />}>
                <CodePage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
