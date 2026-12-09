import React, { useState, useEffect } from 'react';
import { translations, type Lang, calculateStageFromSowingDate } from '../translations';
import type { UserProfileData } from './LoginPage';

interface ProfilePageProps {
  user: UserProfileData;
  lang: Lang;
  onUpdateProfile: (updatedUser: UserProfileData) => void;
  onLogout: () => void;
  onGoToLogin: () => void;
  weatherFeatures?: { dToday: number; forecastRain72h: number };
}

export function ProfilePage({ user, lang, onUpdateProfile, onLogout, onGoToLogin, weatherFeatures }: ProfilePageProps) {
  const t = translations[lang];
  const isGuest = Boolean(user.isGuest || !user.isLoggedIn);

  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [location, setLocation] = useState(user.location || 'Dharwad');
  const [sowingDate, setSowingDate] = useState(user.sowingDate || '');
  const [stage, setStage] = useState(user.stage || 'Sowing');
  const [soil, setSoil] = useState(user.soil || 'Black Soil');
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync local form state whenever active user / guest session changes
  useEffect(() => {
    setName(user.name || '');
    setEmail(isGuest ? '' : (user.email || ''));
    setPhone(user.phone || '');
    setLocation(user.location || 'Dharwad');
    setSowingDate(user.sowingDate || '');
    setStage(user.stage || 'Sowing');
    setSoil(user.soil || 'Black Soil');
    setSavedNotice(false);
  }, [user.farmerId, user.isGuest, user.isLoggedIn, user.name, user.email, user.phone, user.location, user.sowingDate, user.stage, user.soil, isGuest]);

  const handleSowingDateChange = (dateVal: string) => {
    setSowingDate(dateVal);
    if (dateVal) {
      const calc = calculateStageFromSowingDate(dateVal);
      setStage(calc.stageKey);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      ...user,
      name: name.trim(),
      email: isGuest ? '' : email,
      phone: phone.trim(),
      location,
      sowingDate,
      stage,
      soil,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const daysSinceSowing = sowingDate ? calculateStageFromSowingDate(sowingDate).daysElapsed : null;
  const displayName = name || (isGuest ? (lang === 'kn' ? 'ಅತಿಥಿ ಬಳಕೆದಾರ' : 'Guest Farmer') : (lang === 'kn' ? 'ರೈತರು' : 'Farmer'));

  return (
    <div className="profile-container">
      <div className="profile-wrapper">
        {/* Profile Header Card */}
        <div className="profile-header-card">
          <div className="profile-header-left">
            <div className="profile-avatar">
              {name ? name.charAt(0).toUpperCase() : (isGuest ? '🌱' : '👨‍🌾')}
            </div>
            <div className="profile-badge-info">
              <h3>{displayName}</h3>
              <div className="profile-meta-row">
                <span className={`profile-status-pill ${isGuest ? 'guest' : 'auth'}`}>
                  <i className="ti ti-circle-filled" style={{ fontSize: '8px' }} />
                  {isGuest
                    ? (lang === 'kn' ? 'ಅತಿಥಿ ಮೋಡ್ (ತಾತ್ಕಾಲಿಕ)' : 'Guest Mode (Temporary)')
                    : (lang === 'kn' ? 'ನೋಂದಾಯಿತ ರೈತರು' : 'Authenticated Account')}
                </span>
                {!isGuest && email && <span className="profile-id">{email}</span>}
              </div>
            </div>
          </div>

          {isGuest && (
            <button type="button" onClick={onGoToLogin} className="btn-primary profile-signin-cta">
              <i className="ti ti-login" /> {t.navLogin}
            </button>
          )}
        </div>

        {savedNotice && (
          <div className="profile-saved-toast" role="status">
            <i className="ti ti-circle-check" />
            <span>
              {isGuest
                ? (lang === 'kn' ? 'ತಾತ್ಕಾಲಿಕ ಅತಿಥಿ ಜಮೀನು ವಿವರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ!' : 'Temporary guest farm profile updated!')
                : t.profileSavedAlert}
            </span>
          </div>
        )}

        <form onSubmit={handleSave} className="profile-sections-form">
          <div className="profile-cards-grid">
            {/* 1. Personal Information */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-user" /></span>
                <h4>{t.personalSection}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.nameLabel}</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isGuest ? (lang === 'kn' ? 'ಐಚ್ಛಿಕ (ಉದಾ: ಅತಿಥಿ ರೈತರು)' : 'Optional (e.g. Guest Farmer)') : t.namePlaceholder}
                    required={!isGuest}
                  />
                </div>

                {!isGuest && (
                  <div className="form-group">
                    <label>{t.emailLabel}</label>
                    <input
                      type="email"
                      value={email}
                      readOnly
                      className="input-readonly"
                      title={lang === 'kn' ? 'ನೋಂದಾಯಿತ ಇಮೇಲ್' : 'Registered account email'}
                    />
                  </div>
                )}

                <div className="form-group">
                  <label>{t.phoneLabel}</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    maxLength={10}
                  />
                </div>
              </div>
            </section>

            {/* 2. Farm Details */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-map-pin" /></span>
                <h4>{lang === 'kn' ? 'ಜಮೀನು ವಿವರಗಳು' : 'Farm Details'}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.districtLabel}</label>
                  <select value={location} onChange={(e) => setLocation(e.target.value)}>
                    <option value="Dharwad">Dharwad (ಧಾರವಾಡ)</option>
                    <option value="Hubli">Hubli (ಹುಬ್ಬಳ್ಳಿ)</option>
                    <option value="Belagavi">Belagavi (ಬೆಳಗಾವಿ)</option>
                    <option value="Haveri">Haveri (ಹಾವೇರಿ)</option>
                    <option value="Gadag">Gadag (ಗದಗ)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>{t.soilLabel}</label>
                  <select value={soil} onChange={(e) => setSoil(e.target.value)}>
                    <option value="Black Soil">Black Soil (ಕಪ್ಪು ಮಣ್ಣು)</option>
                    <option value="Red Soil">Red Soil (ಕೆಂಪು ಮಣ್ಣು)</option>
                    <option value="Loamy Soil">Loamy Soil (ಎರಡುಮಣ್ಣು)</option>
                  </select>
                </div>
              </div>
            </section>

            {/* 3. Crop Information */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-seeding" /></span>
                <h4>{lang === 'kn' ? 'ಬೆಳೆ ಮಾಹಿತಿ' : 'Crop Information'}</h4>
              </div>
              <div className="profile-fields-stack">
                <div className="form-group">
                  <label>{t.sowingDateLabel}</label>
                  <input
                    type="date"
                    value={sowingDate}
                    onChange={(e) => handleSowingDateChange(e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                  />
                </div>

                <div className="form-group">
                  <label>{t.stageLabel}</label>
                  <select value={stage} onChange={(e) => setStage(e.target.value)}>
                    <option value="Sowing">{lang === 'kn' ? 'ಬಿತ್ತನೆ ಹಂತ (0-15 ದಿನಗಳು)' : 'Sowing (0-15 days)'}</option>
                    <option value="30 days">{lang === 'kn' ? 'ಬೆಳವಣಿಗೆ ಹಂತ (30 ದಿನಗಳು)' : 'Vegetative (30 days)'}</option>
                    <option value="45 days">{lang === 'kn' ? 'ಹೂವು / ತೆನೆ ಹಂತ (45 ದಿನಗಳು)' : 'Flowering (45 days)'}</option>
                    <option value="60 days">{lang === 'kn' ? 'ಕಾಳು ತುಂಬುವ ಹಂತ (60 ದಿನಗಳು)' : 'Grain Filling (60 days)'}</option>
                    <option value="Harvest">{lang === 'kn' ? 'ಕೊಯ್ಲು ಹಂತ' : 'Harvest Stage'}</option>
                  </select>
                </div>

                <div className="profile-stat-pill">
                  <span>{t.sowingCalcPrefix}</span>
                  <strong>
                    {daysSinceSowing !== null
                      ? `${daysSinceSowing} ${lang === 'kn' ? 'ದಿನಗಳು' : 'days'}`
                      : (lang === 'kn' ? 'ಬಿತ್ತನೆ ದಿನಾಂಕ ನಮೂದಿಸಿಲ್ಲ' : 'Not set')}
                  </strong>
                </div>
              </div>
            </section>

            {/* 4. Environmental Parameters */}
            <section className="profile-section-card">
              <div className="profile-card-head">
                <span className="profile-card-icon"><i className="ti ti-cloud-sun" /></span>
                <h4>{lang === 'kn' ? 'ಪರಿಸರ ನಿಯತಾಂಕಗಳು' : 'Environmental Parameters'}</h4>
              </div>
              <div className="env-metrics-grid">
                <div className="env-metric-tile">
                  <span className="env-label">{lang === 'kn' ? 'ಮುಂದಿನ 72 ಗಂ ಮಳೆ' : 'Rain Forecast (72h)'}</span>
                  <span className="env-value">{weatherFeatures ? `${weatherFeatures.forecastRain72h} mm` : '0 mm'}</span>
                </div>
                <div className="env-metric-tile">
                  <span className="env-label">{lang === 'kn' ? 'ಮಣ್ಣಿನ ತೇವಾಂಶ ಕೊರತೆ' : 'Soil Depletion Index'}</span>
                  <span className="env-value">{weatherFeatures ? `${weatherFeatures.dToday} mm` : '60 mm'}</span>
                </div>
              </div>
              <p className="env-note">
                {lang === 'kn'
                  ? 'ಧಾರವಾಡ ಹವಾಮಾನ ಮತ್ತು FAO-56 ಮಾದರಿಯಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನವೀಕರಿಸಲಾಗುತ್ತದೆ.'
                  : 'Updated automatically from Dharwad forecast & FAO-56 soil water model.'}
              </p>
            </section>
          </div>

          <div className="profile-save-bar">
            <button type="submit" className="btn-primary profile-save-btn">
              <i className="ti ti-device-floppy" /> {t.saveProfile}
            </button>
          </div>
        </form>

        {/* Separated Account Session Card */}
        {!isGuest && (
          <div className="profile-logout-card">
            <div>
              <h5>{lang === 'kn' ? 'ಖಾತೆ ಸೆಷನ್' : 'Account Session'}</h5>
              <p>{lang === 'kn' ? 'ಈ ಸಾಧನದಿಂದ ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗೌಟ್ ಮಾಡಿ.' : 'Sign out and clear your session from this device.'}</p>
            </div>
            <button
              type="button"
              className="btn-outline-danger"
              onClick={() => {
                if (window.confirm(t.logoutConfirm)) {
                  onLogout();
                }
              }}
            >
              <i className="ti ti-logout" /> {t.navLogout}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
