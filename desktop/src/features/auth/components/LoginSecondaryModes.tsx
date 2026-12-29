import React from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';

interface LoginSecondaryModesProps {
  mode: 'whatsapp' | 'forgot' | 'sent';
  shaking: boolean;
  formError: string | null;
  loadingKind: null | 'google' | 'submit' | 'wa' | 'forgot';
  waStep: 'phone' | 'otp';
  waPhone: string;
  waCode: string;
  forgotEmail: string;
  forgotErr: boolean;
  onBack: () => void;
  onWaPhoneChange: (val: string) => void;
  onWaCodeChange: (val: string) => void;
  onWhatsAppSubmit: (e: React.FormEvent) => void;
  onForgotEmailChange: (val: string) => void;
  onForgotSubmit: (e: React.FormEvent) => void;
}

export const LoginSecondaryModes: React.FC<LoginSecondaryModesProps> = ({
  mode,
  shaking,
  formError,
  loadingKind,
  waStep,
  waPhone,
  waCode,
  forgotEmail,
  forgotErr,
  onBack,
  onWaPhoneChange,
  onWaCodeChange,
  onWhatsAppSubmit,
  onForgotEmailChange,
  onForgotSubmit,
}) => {
  if (mode === 'whatsapp') {
    return (
      <div className={`lg-mode-enter ${shaking ? 'lg-shake' : ''}`}>
        <button type="button" className="lg-back" onClick={onBack}>
          <ArrowLeft size={20} />
          <span>Voltar</span>
        </button>
        <h1>Entrar com WhatsApp</h1>
        <p className="lg-sub">
          {waStep === 'phone'
            ? 'A gente manda um código numérico de 6 dígitos direto no seu WhatsApp — sem senha.'
            : `Digite o código de 6 dígitos enviado para ${waPhone}.`}
        </p>

        {formError && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[#FDE8E8] text-[#C62828] px-4 py-3 text-[13.5px] font-semibold">
            <AlertCircle size={17} className="shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form className="lg-form" onSubmit={onWhatsAppSubmit} noValidate>
          {waStep === 'phone' ? (
            <div className="lg-field">
              <label htmlFor="lgWaPhone">Número do WhatsApp com DDD</label>
              <div className="lg-input">
                <input
                  id="lgWaPhone"
                  type="tel"
                  placeholder="Ex.: 11988887777"
                  value={waPhone}
                  onChange={(e) => onWaPhoneChange(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="lg-field">
              <label htmlFor="lgWaCode">Código de verificação</label>
              <div className="lg-input">
                <input
                  id="lgWaCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={waCode}
                  onChange={(e) => onWaCodeChange(e.target.value.replace(/\D/g, ''))}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="lg-btn lg-enter"
            disabled={loadingKind !== null}
          >
            {loadingKind === 'wa' && <Loader2 size={20} className="animate-spin" />}
            <span>{waStep === 'phone' ? 'Enviar código' : 'Validar e entrar'}</span>
            <ArrowRight size={20} className="lg-arrow" />
          </button>
        </form>
      </div>
    );
  }

  if (mode === 'forgot') {
    return (
      <div className={`lg-mode-enter ${shaking ? 'lg-shake' : ''}`}>
        <button type="button" className="lg-back" onClick={onBack}>
          <ArrowLeft size={20} />
          <span>Voltar</span>
        </button>
        <h1>Recuperar senha</h1>
        <p className="lg-sub">
          A gente manda um link para o seu e-mail. Você cria uma senha nova e volta pra conversa.
        </p>

        <form className="lg-form" onSubmit={onForgotSubmit} noValidate>
          <div className={`lg-field ${forgotErr ? 'error' : ''}`}>
            <label htmlFor="lgForgotEmail">E-mail da conta</label>
            <div className="lg-input">
              <input
                id="lgForgotEmail"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="voce@exemplo.com"
                value={forgotEmail}
                onChange={(e) => onForgotEmailChange(e.target.value)}
              />
            </div>
            {forgotErr && (
              <p className="lg-msg" role="alert">
                Esse e-mail não parece completo.
              </p>
            )}
          </div>

          <button
            type="submit"
            className="lg-btn lg-enter"
            disabled={loadingKind !== null}
          >
            {loadingKind === 'forgot' && <Loader2 size={20} className="animate-spin" />}
            <span>Enviar link</span>
            <ArrowRight size={20} className="lg-arrow" />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="lg-mode-enter">
      <div className="lg-bigcheck" aria-hidden="true">
        <Check size={38} strokeWidth={2.6} />
      </div>
      <h1>Link a caminho.</h1>
      <p className="lg-sub">
        Se {forgotEmail.trim()} tiver conta no Vito, você receberá instruções de recuperação; ou entre na hora com Google ou WhatsApp.
      </p>
      <div className="lg-actions">
        <button type="button" className="lg-btn lg-enter" onClick={onBack}>
          <span>Voltar para entrar</span>
          <ArrowRight size={20} className="lg-arrow" />
        </button>
      </div>
    </div>
  );
};
