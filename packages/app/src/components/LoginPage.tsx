import React, { useState } from 'react';
import { translations, type Lang, calculateStageFromSowingDate } from '../translations';
import { signInWithEmailPassword, signUpWithEmailPassword } from '../supabase';

export interface UserProfileData {
  farmerId: string;
  name: string;
  email?: string;
  phone: string;
  location: string;
  stage: string;
  soil: string;
  sowingDate?: string;
  isLoggedIn: boolean;
  loginExpiresAt?: number;
}

interface LoginPageProps {
  user: UserProfileData;
  lang: Lang;
  onLogin: (updatedUser: UserProfileData) => void;
  onContinueGuest: () => void;
}

export function LoginPage({ user, lang, onLogin, onContinueGuest }: LoginPageProps) {
  const t = translations[lang];

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(user.email || '');
  const [password, setPassword] = useState('');

  // Create Account fields
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [location, setLocation] = useState(user.location || 'Dharwad');
  const [soil, setSoil] = useState(user.soil || 'Black Soil');
  const [stage, setStage] = useState(user.stage || 'Sowing');
  const [sowingDate, setSowingDate] = useState(user.sowingDate || '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSowingDateChange = (dateVal: string) => {
    setSowingDate(dateVal);
    if (dateVal) {
      const calc = calculateStageFromSowingDate(dateVal);
      setStage(calc.stageKey);
    }
  };

  const handleModeSwitch = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setErrorMsg(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg(lang === 'kn' ? 'ದಯವಿಟ್ಟು ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.' : 'Please enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await signInWithEmailPassword(email, password);
      if (!res.success || !res.profile) {
        setErrorMsg(res.error || (lang === 'kn' ? 'ತಪ್ಪಾದ ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್.' : 'Invalid email or password.'));
        return;
      }
      onLogin(res.profile);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 6) {
      setErrorMsg(lang === 'kn' ? 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.' : 'Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await signUpWithEmailPassword({
        name,
        email,
        password,
        phone,
        location,
        soil,
        stage,
        sowingDate,
      });

      if (!res.success || !res.profile) {
        setErrorMsg(res.error || (lang === 'kn' ? 'ಖಾತೆ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not create account.'));
        return;
      }
      onLogin(res.profile);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-container">
      <div className={`login-card ${mode === 'signup' ? 'signup-wide' : ''}`}>
        {/* Clean Minimal Auth Header (No promotional app info before login) */}
        <div className="login-clean-header">
          <div className="login-clean-icon">🌾</div>
          <h2>{mode === 'login' ? t.signInTab : t.createAccountTab}</h2>
          <p className="login-clean-sub">
            {mode === 'login'
              ? (lang === 'kn' ? 'ನಿಮ್ಮ ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ' : 'Sign in with your email and password')
              : (lang === 'kn' ? 'ನಿಮ್ಮ ಜಮೀನಿನ ವಿವರಗಳೊಂದಿಗೆ ಹೊಸ ಖಾತೆ ತೆರೆಯಿರಿ' : 'Set up your account and farm profile')}
          </p>
        </div>

        {errorMsg && (
          <div className="auth-error-banner" role="alert">
            <i className="ti ti-alert-circle" />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          /* ── TYPICAL LOGIN FORM (Email + Password only) ── */
          <form onSubmit={handleLoginSubmit} className="login-form">
            <div className="form-group">
              <label>
                <i className="ti ti-mail" /> {t.emailLabel}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                autoComplete="email"
                required
              />
            </div>

            <div className="form-group">
              <label>
                <i className="ti ti-lock" /> {t.passwordLabel}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                autoComplete="current-password"
                minLength={6}
                required
              />
            </div>

            <button type="submit" className="btn-primary login-submit-btn" disabled={isSubmitting}>
              <i className="ti ti-login" />{' '}
              {isSubmitting ? (lang === 'kn' ? 'ಲಾಗಿನ್ ಆಗುತ್ತಿದೆ...' : 'Signing in...') : t.loginSubmit}
            </button>

            <div className="auth-footer-switch">
              <span>{lang === 'kn' ? 'ಖಾತೆ ಇಲ್ಲವೇ?' : "Don't have an account?"}</span>{' '}
              <button type="button" onClick={() => handleModeSwitch('signup')} className="auth-link-btn">
                {t.createAccountTab}
              </button>
            </div>
          </form>
        ) : (
          /* ── CREATE ACCOUNT FORM (Spacious, uncluttered) ── */
          <form onSubmit={handleSignUpSubmit} className="login-form signup-form">
            <div className="login-row-2col">
              <div className="form-group">
                <label>
                  <i className="ti ti-user" /> {t.nameLabel}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.namePlaceholder}
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  <i className="ti ti-phone" /> {t.phoneLabel}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t.phonePlaceholder}
                  maxLength={10}
                />
              </div>
            </div>

            <div className="login-row-2col">
              <div className="form-group">
                <label>
                  <i className="ti ti-mail" /> {t.emailLabel}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  <i className="ti ti-lock" /> {t.passwordLabel}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
            </div>

            <div className="login-row-2col">
              <div className="form-group">
                <label>
                  <i className="ti ti-map-pin" /> {t.districtLabel}
                </label>
                <select value={location} onChange={(e) => setLocation(e.target.value)}>
                  <option value="Dharwad">Dharwad (ಧಾರವಾಡ)</option>
                  <option value="Hubli">Hubli (ಹುಬ್ಬಳ್ಳಿ)</option>
                  <option value="Belagavi">Belagavi (ಬೆಳಗಾವಿ)</option>
                  <option value="Haveri">Haveri (ಹಾವೇರಿ)</option>
                  <option value="Gadag">Gadag (ಗದಗ)</option>
                </select>
              </div>

              <div className="form-group">
                <label>
                  <i className="ti ti-layers-subtract" /> {t.soilLabel}
                </label>
                <select value={soil} onChange={(e) => setSoil(e.target.value)}>
                  <option value="Black Soil">Black Soil (ಕಪ್ಪು ಮಣ್ಣು)</option>
                  <option value="Red Soil">Red Soil (ಕೆಂಪು ಮಣ್ಣು)</option>
                  <option value="Loamy Soil">Loamy Soil (ಎರಡುಮಣ್ಣು)</option>
                </select>
              </div>
            </div>

            <div className="login-row-2col">
              <div className="form-group">
                <label>
                  <i className="ti ti-plant" /> {t.stageLabel}
                </label>
                <select value={stage} onChange={(e) => setStage(e.target.value)}>
                  <option value="Sowing">{lang === 'kn' ? 'ಬಿತ್ತನೆ (0-15 ದಿನ)' : 'Sowing (0-15d)'}</option>
                  <option value="30 days">{lang === 'kn' ? 'ಬೆಳವಣಿಗೆ (30 ದಿನ)' : 'Vegetative (30d)'}</option>
                  <option value="45 days">{lang === 'kn' ? 'ಹೂವು / ತೆನೆ (45 ದಿನ)' : 'Flowering (45d)'}</option>
                  <option value="60 days">{lang === 'kn' ? 'ಕಾಳು ತುಂಬುವ (60 ದಿನ)' : 'Grain Fill (60d)'}</option>
                  <option value="Harvest">{lang === 'kn' ? 'ಕೊಯ್ಲು ಹಂತ' : 'Harvest'}</option>
                </select>
              </div>

              <div className="form-group">
                <label>
                  <i className="ti ti-calendar" /> {t.sowingDateOptionalLabel}
                </label>
                <input
                  type="date"
                  value={sowingDate}
                  onChange={(e) => handleSowingDateChange(e.target.value)}
                  max={new Date().toISOString().split('T')[0]}
                />
              </div>
            </div>

            {sowingDate && (
              <div className="login-sowing-badge">
                <i className="ti ti-sparkles" />
                <span>
                  {t.sowingCalcPrefix}: {calculateStageFromSowingDate(sowingDate).daysElapsed} {lang === 'kn' ? 'ದಿನಗಳು' : 'days'} ➔ {lang === 'kn' ? calculateStageFromSowingDate(sowingDate).labelKn : calculateStageFromSowingDate(sowingDate).labelEn}
                </span>
              </div>
            )}

            <button type="submit" className="btn-primary login-submit-btn" disabled={isSubmitting}>
              <i className="ti ti-user-plus" />{' '}
              {isSubmitting ? (lang === 'kn' ? 'ಖಾತೆ ರಚಿಸಲಾಗುತ್ತಿದೆ...' : 'Creating account...') : t.createAccountSubmit}
            </button>

            <div className="auth-footer-switch">
              <span>{lang === 'kn' ? 'ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ?' : 'Already have an account?'}</span>{' '}
              <button type="button" onClick={() => handleModeSwitch('login')} className="auth-link-btn">
                {t.signInTab}
              </button>
            </div>
          </form>
        )}

        <div className="login-divider">
          <span>{lang === 'kn' ? 'ಅಥವಾ' : 'OR'}</span>
        </div>

        <button type="button" onClick={onContinueGuest} className="btn-secondary login-guest-btn">
          <i className="ti ti-user-check" /> {t.guestContinue}
        </button>
      </div>
    </div>
  );
}
