import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { Dashboard } from './components/Dashboard.tsx';
import { DocsView } from './components/DocsView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import type {
  AppView,
  ConfigStatus,
  ModelsApiResponse,
} from './types/marketplace.ts';

function AppContent() {
  const { user, authReady } = useAuth();
  const [view, setView] = useState<AppView>('landing');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [modelsData, setModelsData] = useState<ModelsApiResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(true);

  const loadServerState = useCallback(async () => {
    setModelsLoading(true);
    try {
      const [configRes, modelsRes] = await Promise.all([
        fetch('/api/config/status'),
        fetch('/api/models'),
      ]);
      if (configRes.ok) {
        setConfigStatus((await configRes.json()) as ConfigStatus);
      }
      if (modelsRes.ok) {
        setModelsData((await modelsRes.json()) as ModelsApiResponse);
      }
    } catch (err) {
      console.error('Failed to fetch gateway status:', err);
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadServerState();
  }, [loadServerState]);

  const handleOpenAuthOrDashboard = () => {
    if (user) {
      setView('dashboard');
    } else {
      setAuthModalOpen(true);
    }
  };

  if (view === 'dashboard') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center text-sm text-[#A1A1AA]">
          Loading account...
        </div>
      );
    }
    if (!user) {
      return (
        <>
          <LandingPage
            configStatus={configStatus}
            modelsData={modelsData}
            modelsLoading={modelsLoading}
            onRefreshModels={() => void loadServerState()}
            onOpenAuth={() => setAuthModalOpen(true)}
            onGoDashboard={handleOpenAuthOrDashboard}
            onGoDocs={() => setView('docs')}
            onGoHome={() => setView('landing')}
          />
          <AuthModal
            open={true}
            onClose={() => setView('landing')}
            onSuccess={() => {
              setAuthModalOpen(false);
              setView('dashboard');
            }}
          />
        </>
      );
    }

    return (
      <Dashboard
        configStatus={configStatus}
        modelsData={modelsData}
        modelsLoading={modelsLoading}
        onRefreshModels={() => void loadServerState()}
        onBackHome={() => setView('landing')}
      />
    );
  }

  if (view === 'docs') {
    return <DocsView onBack={() => setView('landing')} />;
  }

  return (
    <>
      <LandingPage
        configStatus={configStatus}
        modelsData={modelsData}
        modelsLoading={modelsLoading}
        onRefreshModels={() => void loadServerState()}
        onOpenAuth={handleOpenAuthOrDashboard}
        onGoDashboard={handleOpenAuthOrDashboard}
        onGoDocs={() => setView('docs')}
        onGoHome={() => setView('landing')}
      />
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          setAuthModalOpen(false);
          setView('dashboard');
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
