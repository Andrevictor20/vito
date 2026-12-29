import React from 'react';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';

interface LoginEmailFormProps {
  creating: boolean;
  name: string;
  email: string;
  password: string;
  rememberMe: boolean;
  showPassword: boolean;
  capsLockOn: boolean;
  nameErr: boolean;
  emailErr: boolean;
  passErr: string | null;
  loading: boolean;
  passInputRef: React.RefObject<HTMLInputElement | null>;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onRememberChange: (checked: boolean) => void;
  onPassFocus: () => void;
  onPassBlur: () => void;
  onCapsCheck: (on: boolean) => void;
  onEyeToggle: () => void;
  onForgotClick: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const LoginEmailForm: React.FC<LoginEmailFormProps> = ({
  creating,
  name,
  email,
  password,
  rememberMe,
  showPassword,
  capsLockOn,
  nameErr,
  emailErr,
  passErr,
  loading,
  passInputRef,
  onNameChange,
  onEmailChange,
  onPasswordChange,
  onRememberChange,
  onPassFocus,
  onPassBlur,
  onCapsCheck,
  onEyeToggle,
  onForgotClick,
  onSubmit,
}) => (
  <form className="lg-form" id="lg-mail" onSubmit={onSubmit} noValidate>
    {creating && (
      <div className={`lg-field ${nameErr ? 'error' : ''}`}>
        <label htmlFor="lgName">Seu nome</label>
        <div className="lg-input">
          <input
            id="lgName"
            type="text"
            autoComplete="name"
            placeholder="Como o Vito te chama?"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
          />
        </div>
        {nameErr && <p className="lg-msg" role="alert">Conta pra gente seu nome.</p>}
      </div>
    )}

    <div className={`lg-field ${emailErr ? 'error' : ''}`}>
      <label htmlFor="lgEmail">E-mail</label>
      <div className="lg-input">
        <input
          id="lgEmail"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="voce@exemplo.com"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
        />
      </div>
      {emailErr && (
        <p className="lg-msg" role="alert">
          Esse e-mail não parece completo.
        </p>
      )}
    </div>

    <div className={`lg-field ${passErr ? 'error' : ''}`}>
      <label htmlFor="lgPass">Senha</label>
      <div className="lg-input">
        <input
          ref={passInputRef}
          id="lgPass"
          type={showPassword ? 'text' : 'password'}
          autoComplete={creating ? 'new-password' : 'current-password'}
          placeholder={creating ? 'Crie uma senha (mín. 8 caracteres)' : 'Sua senha'}
          value={password}
          onFocus={onPassFocus}
          onBlur={onPassBlur}
          onKeyDown={(e) => onCapsCheck(e.getModifierState('CapsLock'))}
          onKeyUp={(e) => onCapsCheck(e.getModifierState('CapsLock'))}
          onChange={(e) => onPasswordChange(e.target.value)}
        />
        <button
          type="button"
          className="lg-eye"
          onClick={onEyeToggle}
          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={showPassword}
        >
          {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {capsLockOn && (
        <p className="lg-caps" role="status">
          Caps Lock ligado — a senha diferencia maiúsculas.
        </p>
      )}
      {passErr && (
        <p className="lg-msg" role="alert">
          {passErr}
        </p>
      )}
    </div>

    {!creating && (
      <div className="lg-form-row">
        <label className="lg-remember">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => onRememberChange(e.target.checked)}
          />
          <span>Manter conectado</span>
        </label>
        <button type="button" className="lg-link" onClick={onForgotClick}>
          Esqueci minha senha
        </button>
      </div>
    )}

    <button type="submit" className="lg-btn lg-enter" disabled={loading}>
      {loading && <Loader2 size={20} className="animate-spin" />}
      <span>{creating ? 'Criar conta' : 'Entrar'}</span>
      <ArrowRight size={20} className="lg-arrow" />
    </button>
  </form>
);
