import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { MascotSkinProvider } from '@/context/MascotSkinContext';
import { SplashScreen } from '@/features/auth/components/SplashScreen';
import {
  PostLoginPermissionsModal,
  hasPromptedDesktopPerms,
} from '@/features/auth/components/PostLoginPermissionsModal';
import { AppRouter } from './router';

export const App: React.FC = () => {
  const { user, loading } = useAuth();
  const [splashDone, setSplashDone] = useState(false);
  const [showPerms, setShowPerms] = useState(false);
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = user?.id ?? null;
    const prevId = prevUserIdRef.current;
    prevUserIdRef.current = currentId;

    if (!currentId) {
      setShowPerms(false);
      return;
    }

    if (!loading && prevId === null && !hasPromptedDesktopPerms()) {
      const t = setTimeout(() => setShowPerms(true), 650);
      return () => clearTimeout(t);
    }
  }, [user?.id, loading]);

  return (
    <MascotSkinProvider userId={user?.id ?? null}>
      <AppRouter />
      {user && (
        <PostLoginPermissionsModal
          isOpen={showPerms}
          onClose={() => setShowPerms(false)}
        />
      )}
      {(loading || !splashDone) && (
        <SplashScreen
          autoDismiss
          durationMs={900}
          onFinish={() => setSplashDone(true)}
        />
      )}
    </MascotSkinProvider>
  );
};
