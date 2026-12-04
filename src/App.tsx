import { useCallback, useEffect, useRef, useState } from 'react';
import { CombatHUD, MatchOverlayModal } from './components/CombatHUD';
import { LobbyModals } from './components/LobbyModals';
import { LobbyOverlay } from './components/LobbyOverlay';
import { MobileTouchControls } from './components/MobileTouchControls';
import { MBFireEngine } from './game/engine';
import { applyMatchResultToProfile, loadProfile, saveProfile } from './game/storage';
import {
  AppScreen,
  DamagePopup,
  EmoteId,
  HudState,
  KillFeedItem,
  LobbyModalTab,
  MatchResult,
  MinimapSnapshot,
  PlayerProfile,
  TouchControlState,
} from './game/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MBFireEngine | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [activeTab, setActiveTab] = useState<LobbyModalTab>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [minimap, setMinimap] = useState<MinimapSnapshot | null>(null);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [damagePopups, setDamagePopups] = useState<DamagePopup[]>([]);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);

  // Keep latest profile in ref so engine callbacks stay stable without tearing down WebGL
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const updateProfile = useCallback((updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      saveProfile(next);
      engineRef.current?.updateProfile(next);
      return next;
    });
  }, []);

  // Mount isolated Three.js WebGL engine once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new MBFireEngine(container, profileRef.current, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onMinimapUpdate: (snap) => setMinimap(snap),
      onKillFeed: (item) => {
        setKillFeed((prev) => [item, ...prev].slice(0, 5));
      },
      onDamagePopup: (popup) => {
        setDamagePopups((prev) => [...prev.slice(-6), popup]);
        window.setTimeout(() => {
          setDamagePopups((prev) => prev.filter((p) => p.id !== popup.id));
        }, 720);
      },
      onMatchEnd: (result) => {
        setMatchResult(result);
        setScreen('match_over');
        setProfile((prev) => {
          const updated = applyMatchResultToProfile(prev, result);
          engine.updateProfile(updated);
          return updated;
        });
      },
      onPauseRequest: () => {
        setScreen('paused');
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcut: Enter or Space in Lobby (when no modal/input is open) deploys immediately
  const handleDeploy = useCallback(() => {
    setActiveTab(null);
    setKillFeed([]);
    setDamagePopups([]);
    setMatchResult(null);
    setScreen('playing');
    engineRef.current?.startMatch();
  }, []);

  useEffect(() => {
    if (screen !== 'lobby' || activeTab !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleDeploy();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, activeTab, handleDeploy]);

  // Prune old kill feed entries every 2s
  useEffect(() => {
    if (killFeed.length === 0) return;
    const id = window.setInterval(() => {
      const now = performance.now();
      setKillFeed((prev) => prev.filter((k) => now - k.timestamp < 6500));
    }, 1500);
    return () => window.clearInterval(id);
  }, [killFeed.length]);

  const handleToggleMute = useCallback(() => {
    updateProfile((p) => ({
      ...p,
      settings: { ...p.settings, muted: !p.settings.muted },
    }));
  }, [updateProfile]);

  const handleToggleMobileControls = useCallback(() => {
    updateProfile((p) => ({
      ...p,
      settings: { ...p.settings, mobileControls: !p.settings.mobileControls },
    }));
  }, [updateProfile]);

  const handleTriggerLobbyEmote = useCallback((emoteId: EmoteId) => {
    engineRef.current?.triggerLobbyEmote(emoteId);
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseMatch();
    setScreen('paused');
  }, []);

  const handleResume = useCallback(() => {
    setScreen('playing');
    engineRef.current?.resumeMatch();
  }, []);

  const handleReturnLobby = useCallback(() => {
    setActiveTab(null);
    setMatchResult(null);
    setHud(null);
    setScreen('lobby');
    engineRef.current?.returnToLobby();
  }, []);

  const handleTouchState = useCallback((next: Partial<TouchControlState>) => {
    engineRef.current?.setTouchState(next);
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.addTouchLookDelta(dx, dy);
  }, []);

  const handleAction = useCallback(
    (
      action:
        | 'jump'
        | 'crouch'
        | 'reload'
        | 'gloo'
        | 'medkit'
        | 'scope'
        | 'skill'
        | 'grenade'
        | 'switch'
        | 'emote',
    ) => {
      engineRef.current?.triggerMobileAction(action);
    },
    [],
  );

  const handleSwitchWeapon = useCallback((slot: 0 | 1) => {
    engineRef.current?.selectWeaponSlot(slot);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0E14]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Lobby / Title Screen Layer */}
      {screen === 'lobby' && (
        <>
          <LobbyOverlay
            profile={profile}
            activeTab={activeTab}
            onOpenTab={setActiveTab}
            onDeploy={handleDeploy}
            onTriggerEmote={handleTriggerLobbyEmote}
            onToggleMute={handleToggleMute}
          />
          <LobbyModals
            activeTab={activeTab}
            profile={profile}
            onClose={() => setActiveTab(null)}
            onUpdateProfile={updateProfile}
            onTriggerEmote={handleTriggerLobbyEmote}
            onDeploy={handleDeploy}
          />
        </>
      )}

      {/* Active Match HUD & Optional Android Multi-Touch Controls */}
      {screen === 'playing' && hud && (
        <>
          <CombatHUD
            hud={hud}
            minimap={minimap}
            killFeed={killFeed}
            damagePopups={damagePopups}
            muted={profile.settings.muted}
            mobileControls={profile.settings.mobileControls}
            onToggleMute={handleToggleMute}
            onToggleMobileControls={handleToggleMobileControls}
            onPause={handlePause}
            onSwitchWeapon={handleSwitchWeapon}
            onAction={handleAction}
          />
          {profile.settings.mobileControls && (
            <MobileTouchControls
              hud={hud}
              onTouchState={handleTouchState}
              onLookDelta={handleTouchLook}
              onAction={handleAction}
            />
          )}
        </>
      )}

      {/* Pause & Match Over Modals */}
      {(screen === 'paused' || screen === 'match_over') && (
        <MatchOverlayModal
          mode={screen}
          result={matchResult}
          onResume={handleResume}
          onRestart={handleDeploy}
          onReturnLobby={handleReturnLobby}
        />
      )}
    </div>
  );
}
