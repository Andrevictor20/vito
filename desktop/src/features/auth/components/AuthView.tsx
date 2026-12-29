import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { VitoMascot } from '@/components/common/VitoMascot';
import { MASCOT_PRESETS } from '@/components/mascot/mascotPalettes';
import { GoogleIcon } from '@/components/common/GoogleIcon';
import { api, getDesktopDeviceName } from '@/services/api';
import { LegalDocModal, type LegalDocKind } from './LegalDocModal';
import { LoginEmailForm } from './LoginEmailForm';
import { LOGIN_SCENES, LoginSceneStage } from './LoginSceneStage';
import { LoginSecondaryModes } from './LoginSecondaryModes';

type PanelMode = 'auth' | 'whatsapp' | 'forgot' | 'sent';

export const AuthView: React.FC = () => {
  const { login, register, loginWithWhatsApp } = useAuth();

  const [sceneIndex, setSceneIndex] = useState(0);
  const [prevSceneIndex, setPrevSceneIndex] = useState<number | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [paused, setPaused] = useState(false);

  const [mode, setMode] = useState<PanelMode>('auth');
  const [creating, setCreating] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [passFocused, setPassFocused] = useState(false);
  const [peekTemp, setPeekTemp] = useState(false);

  const [waStep, setWaStep] = useState<'phone' | 'otp'>('phone');
  const [waPhone, setWaPhone] = useState('');
  const [waCode, setWaCode] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');

  const [nameErr, setNameErr] = useState(false);
  const [emailErr, setEmailErr] = useState(false);
  const [passErr, setPassErr] = useState<string | null>(null);
  const [forgotErr, setForgotErr] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadingKind, setLoadingKind] = useState<null | 'google' | 'submit' | 'wa' | 'forgot'>(null);
  const [shaking, setShaking] = useState(false);
  const [mascotReacting, setMascotReacting] = useState(false);

  const passInputRef = useRef<HTMLInputElement>(null);
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('error') || params.get('err');
      if (err) {
        setFormError(`Falha na autenticação: ${decodeURIComponent(err)}`);
      }
    }
    return () => {
      if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
    };
  }, []);

  const triggerReact = useCallback(() => {
    setMascotReacting(true);
    setTimeout(() => setMascotReacting(false), 720);
  }, []);

  const goScene = useCallback(
    (next: number) => {
      if (next === sceneIndex || swapping) return;
      setSwapping(true);
      setPrevSceneIndex(sceneIndex);
      setSceneIndex(next);
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
      swapTimerRef.current = setTimeout(() => {
        setSwapping(false);
        setTimeout(() => setPrevSceneIndex(null), 600);
      }, 280);
    },
    [sceneIndex, swapping]
  );

  useEffect(() => {
    if (paused || mode !== 'auth') return;
    const id = setInterval(() => {
      if (!document.hidden) {
        goScene((sceneIndex + 1) % LOGIN_SCENES.length);
      }
    }, 4600);
    return () => clearInterval(id);
  }, [goScene, mode, paused, sceneIndex]);

  const triggerShake = () => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setTimeout(() => setShaking(false), 400);
  };

  const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

  const clearErrors = () => {
    setNameErr(false);
    setEmailErr(false);
    setPassErr(null);
    setForgotErr(false);
    setFormError(null);
  };

  const handleGoBackLanding = () => {
    window.location.assign('/');
  };

  const handleGoogleLogin = () => {
    if (loadingKind) return;
    setFormError(null);
    setLoadingKind('google');
    triggerReact();
    const redirectUrl = encodeURIComponent(`${window.location.origin}/auth/callback`);
    const deviceName = encodeURIComponent(getDesktopDeviceName());
    const apiBase = (import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || '';
    window.location.href = `${apiBase}/api/v1/auth/google/start?mode=login&redirect_scheme=${redirectUrl}&device_name=${deviceName}`;
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingKind) return;
    clearErrors();

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const nErr = creating && !cleanName;
    const eErr = !validEmail(cleanEmail);
    const pMsg = creating
      ? password.length < 8
        ? 'Use pelo menos 8 caracteres.'
        : null
      : !password
        ? 'Digite sua senha.'
        : null;

    setNameErr(nErr);
    setEmailErr(eErr);
    setPassErr(pMsg);

    if (nErr || eErr || pMsg) {
      triggerShake();
      return;
    }

    setLoadingKind('submit');
    try {
      if (creating) {
        await register(cleanName, cleanEmail, password);
      } else {
        await login(cleanEmail, password);
      }
      if (!rememberMe && typeof window !== 'undefined') {
        sessionStorage.setItem('@vito_ephemeral_session', '1');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      setFormError(msg || 'Não foi possível entrar. Confira seus dados e tente de novo.');
      triggerShake();
    } finally {
      setLoadingKind(null);
    }
  };

  const handleWhatsAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingKind) return;
    setFormError(null);
    const cleanPhone = waPhone.replace(/[^\d+]/g, '');

    if (waStep === 'phone') {
      if (!cleanPhone || cleanPhone.length < 10) {
        setFormError('Informe um número de WhatsApp válido com DDD.');
        triggerShake();
        return;
      }
      setLoadingKind('wa');
      try {
        await api.requestWhatsAppOTP(cleanPhone);
        setWaStep('otp');
        triggerReact();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        setFormError(msg || 'Falha ao enviar o código no WhatsApp.');
        triggerShake();
      } finally {
        setLoadingKind(null);
      }
      return;
    }

    const cleanCode = waCode.trim();
    if (cleanCode.length !== 6) {
      setFormError('O código de verificação tem 6 dígitos.');
      triggerShake();
      return;
    }

    setLoadingKind('wa');
    try {
      await loginWithWhatsApp(cleanPhone, cleanCode);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      setFormError(msg || 'Código incorreto ou expirado. Tente novamente.');
      triggerShake();
    } finally {
      setLoadingKind(null);
    }
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = !validEmail(forgotEmail);
    setForgotErr(bad);
    if (bad) {
      triggerShake();
      return;
    }
    setLoadingKind('forgot');
    setTimeout(() => {
      setLoadingKind(null);
      setMode('sent');
      triggerReact();
    }, 550);
  };

  const handleEyeToggle = () => {
    const next = !showPassword;
    setShowPassword(next);
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    if (next) {
      setPeekTemp(true);
      peekTimerRef.current = setTimeout(() => setPeekTemp(false), 1400);
    } else {
      setPeekTemp(false);
    }
    passInputRef.current?.focus();
  };

  return (
    <div
      className="vito-login-view opening"
      data-scene={sceneIndex}
      role="main"
      aria-label="Entrar no Vito"
    >
      <header className="lg-top">
        <button
          type="button"
          className="lg-brand"
          onClick={handleGoBackLanding}
          aria-label="Vito, voltar para a página inicial"
        >
          <VitoMascot size={36} skin={MASCOT_PRESETS[0]} darkStage={false} state="blink" />
          <span>vito</span>
        </button>

        <div className="lg-top-right">
          <span className="lg-top-note">
            {creating ? 'Já tem conta?' : 'Ainda não tem conta?'}
          </span>
          <button
            type="button"
            className="lg-btn lg-soft"
            id="lgModeToggle"
            onClick={() => {
              setCreating((c) => !c);
              setMode('auth');
              clearErrors();
              triggerReact();
            }}
          >
            {creating ? 'Entrar' : 'Criar conta'}
          </button>
          <button type="button" className="lg-btn lg-soft" onClick={handleGoBackLanding}>
            Voltar
          </button>
        </div>
      </header>

      <div className="lg-grid">
        <LoginSceneStage
          sceneIndex={sceneIndex}
          prevSceneIndex={prevSceneIndex}
          swapping={swapping}
          mascotShy={!showPassword && passFocused}
          mascotPeek={showPassword && peekTemp}
          mascotReacting={mascotReacting}
          onSelectScene={(idx) => {
            goScene(idx);
            triggerReact();
          }}
          onPauseChange={setPaused}
          onMascotTap={() => {
            goScene((sceneIndex + 1) % LOGIN_SCENES.length);
            triggerReact();
          }}
        />

        <section
          className="lg-panel"
          aria-label="Acesso à conta"
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setPaused(false);
            }
          }}
        >
          {mode === 'auth' && (
            <div className={`lg-mode-enter ${shaking ? 'lg-shake' : ''}`}>
              <h1>
                {creating ? (
                  <>
                    Prazer,
                    <br />
                    eu sou o Vito.
                  </>
                ) : (
                  <>
                    Que bom te ver
                    <br />
                    de novo.
                  </>
                )}
              </h1>
              <p className="lg-sub">
                {creating
                  ? 'Crie sua conta e o Vito já começa organizando seu dia — agenda, e-mails, finanças e rotinas numa conversa só.'
                  : 'Entre e o Vito retoma seu dia de onde parou — agenda, e-mails, finanças e rotinas numa conversa só.'}
              </p>

              {formError && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[#FDE8E8] text-[#C62828] px-4 py-3 text-[13.5px] font-semibold">
                  <AlertCircle size={17} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="lg-actions">
                <button
                  type="button"
                  id="lg-google"
                  className="lg-btn lg-google"
                  disabled={loadingKind !== null}
                  onClick={handleGoogleLogin}
                >
                  {loadingKind === 'google' ? (
                    <Loader2 size={20} className="animate-spin" />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                      <GoogleIcon size={16} />
                    </span>
                  )}
                  <span>
                    {creating ? 'Criar conta com Google' : 'Continuar com Google'}
                  </span>
                </button>

                <button
                  type="button"
                  id="lg-wa"
                  className="lg-btn lg-wa"
                  disabled={loadingKind !== null}
                  onClick={() => { clearErrors(); setWaStep('phone'); setMode('whatsapp'); }}
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" fill="#25D366" />
                    <path fill="#fff" d="M12 5.2a6.8 6.8 0 0 0-5.8 10.3L5.2 19l3.6-1A6.8 6.8 0 1 0 12 5.2z" />
                    <path fill="#25D366" d="M9.3 8.6c.2-.5.5-.5.8-.5h.6c.2 0 .4 0 .6.5l.7 1.7c.1.2 0 .4-.1.6l-.5.6c.6 1.1 1.5 2 2.7 2.6l.6-.5c.2-.2.4-.2.6-.1l1.7.8c.4.2.5.4.4.7-.2.8-1 1.4-1.9 1.3-3.6-.4-6.5-3.3-6.9-6.9-.1-.8.3-1.5.7-1.8z" />
                  </svg>
                  <span>WhatsApp</span>
                </button>
              </div>

              <div className="lg-divider" aria-label="Entrar com E-mail">
                ou com e-mail
              </div>

              <LoginEmailForm
                creating={creating}
                name={name}
                email={email}
                password={password}
                rememberMe={rememberMe}
                showPassword={showPassword}
                capsLockOn={capsLockOn}
                nameErr={nameErr}
                emailErr={emailErr}
                passErr={passErr}
                loading={loadingKind !== null}
                passInputRef={passInputRef}
                onNameChange={(v) => { setName(v); setNameErr(false); }}
                onEmailChange={(v) => { setEmail(v); setEmailErr(false); setFormError(null); }}
                onPasswordChange={(v) => { setPassword(v); setPassErr(null); setFormError(null); }}
                onRememberChange={setRememberMe}
                onPassFocus={() => setPassFocused(true)}
                onPassBlur={() => { setPassFocused(false); setCapsLockOn(false); }}
                onCapsCheck={setCapsLockOn}
                onEyeToggle={handleEyeToggle}
                onForgotClick={() => { setForgotEmail(email); clearErrors(); setMode('forgot'); }}
                onSubmit={handleAuthSubmit}
              />

              <p className="lg-terms">
                Ao continuar, você concorda com os{' '}
                <button type="button" onClick={() => setLegalDoc('terms')}>Termos de Uso</button>{' '}
                e a{' '}
                <button type="button" onClick={() => setLegalDoc('priv')}>Política de Privacidade</button>
                . Uso a partir de 13 anos.
              </p>
            </div>
          )}

          {mode !== 'auth' && (
            <LoginSecondaryModes
              mode={mode}
              shaking={shaking}
              formError={formError}
              loadingKind={loadingKind}
              waStep={waStep}
              waPhone={waPhone}
              waCode={waCode}
              forgotEmail={forgotEmail}
              forgotErr={forgotErr}
              onBack={() => { clearErrors(); setMode('auth'); }}
              onWaPhoneChange={(v) => { setWaPhone(v); setFormError(null); }}
              onWaCodeChange={(v) => { setWaCode(v); setFormError(null); }}
              onWhatsAppSubmit={handleWhatsAppSubmit}
              onForgotEmailChange={(v) => { setForgotEmail(v); setForgotErr(false); }}
              onForgotSubmit={handleForgotSubmit}
            />
          )}
        </section>
      </div>

      <footer className="lg-foot">
        <span>© {new Date().getFullYear()} Vito</span>
        <button type="button" onClick={() => setLegalDoc('terms')}>Termos</button>
        <button type="button" onClick={() => setLegalDoc('priv')}>Privacidade</button>
        <span className="spacer" />
        <span>Feito para o seu dia inteiro</span>
      </footer>

      <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};
