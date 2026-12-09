import React, { useState } from 'react';
import { translations, type Lang, calculateStageFromSowingDate } from '../translations';
import { fetchFarmerProfile } from '../supabase';

export interface UserProfileData {
  farmerId: string;
  name: string;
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

  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [location, setLocation] = useState(user.location || 'Dharwad');
  const [sowingDate, setSowingDate] = useState(user.sowingDate || '');
  const [stage, setStage] = useState(user.stage || 'Sowing');
  const [soil, setSoil] = useState(user.soil || 'Black Soil');
  const [isSearching, setIsSearching] = useState(false);

  const handleSowingDateChange = (dateVal: string) => {
    setSowingDate(dateVal);
    if (dateVal) {
      const calc = calculateStageFromSowingDate(dateVal);
      setStage(calc.stageKey);
    }
  };

  const handlePhoneBlur = async () => {
    const clean = phone.trim();
    if (clean.length >= 10) {
      setIsSearching(true);
      try {
        const existing = await fetchFarmerProfile(clean);
        if (existing) {
          if (existing.name) setName(existing.name);
          if (existing.location) setLocation(existing.location);
          if (existing.sowingDate) setSowingDate(existing.sowingDate);
          if (existing.stage) setStage(existing.stage);
          if (existing.soil) setSoil(existing.soil);
        }
      } finally {
        setIsSearching(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.trim();
    onLogin({
      farmerId: user.farmerId || (cleanPhone ? `f_${cleanPhone}` : `f_${Date.now()}`),
      name: name.trim() || 'Farmer',
      phone: cleanPhone,
      location,
      sowingDate,
      stage,
      soil,
      isLoggedIn: true,
    });
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <div className="login-logo">🌾</div>
          <h2>{t.loginTitle}</h2>
          <p className="login-sub">{t.loginSubtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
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
              onBlur={handlePhoneBlur}
              placeholder={t.phonePlaceholder}
              maxLength={10}
            />
          </div>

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
              <i className="ti ti-calendar" /> {t.sowingDateLabel}
            </label>
            <input
              type="date"
              value={sowingDate}
              onChange={(e) => handleSowingDateChange(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
            />
            {sowingDate && (
              <div style={{ marginTop: '6px', fontSize: '12px', color: '#059669', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <i className="ti ti-sparkles" />
                <span>
                  {t.sowingCalcPrefix}: {calculateStageFromSowingDate(sowingDate).daysElapsed} {lang === 'kn' ? 'ದಿನಗಳು' : 'days'} ➔ {lang === 'kn' ? calculateStageFromSowingDate(sowingDate).labelKn : calculateStageFromSowingDate(sowingDate).labelEn}
                </span>
              </div>
            )}
          </div>

          <div className="form-group">
            <label>
              <i className="ti ti-plant" /> {t.stageLabel}
            </label>
            <select value={stage} onChange={(e) => setStage(e.target.value)}>
              <option value="Sowing">{lang === 'kn' ? 'ಬಿತ್ತನೆ ಹಂತ (0-15 ದಿನಗಳು)' : 'Sowing (0-15 days)'}</option>
              <option value="30 days">{lang === 'kn' ? 'ಬೆಳವಣಿಗೆ ಹಂತ (30 ದಿನಗಳು)' : 'Vegetative (30 days)'}</option>
              <option value="45 days">{lang === 'kn' ? 'ಹೂವು / ತೆನೆ ಹಂತ (45 ದಿನಗಳು)' : 'Flowering (45 days)'}</option>
              <option value="60 days">{lang === 'kn' ? 'ಕಾಳು ತುಂಬುವ ಹಂತ (60 ದಿನಗಳು)' : 'Grain Filling (60 days)'}</option>
              <option value="Harvest">{lang === 'kn' ? 'ಕೊಯ್ಲು ಹಂತ' : 'Harvest Stage'}</option>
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

          <button type="submit" className="btn btn-primary">
            <i className="ti ti-login" /> {t.loginSubmit}
          </button>
        </form>

        <div className="login-divider">
          <span>{lang === 'kn' ? 'ಅಥವಾ' : 'OR'}</span>
        </div>

        <button type="button" onClick={onContinueGuest} className="btn btn-secondary">
          <i className="ti ti-user-check" /> {t.guestContinue}
        </button>
      </div>
    </div>
  );
}
