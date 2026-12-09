import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MaizeAdvisorCore } from '@advisor/core';
import { MockGeminiPort } from '@advisor/core/src/network/ports';
import { type NLUPort } from '@advisor/core/src/network/ports';

import './styles/tokens.css';
import './styles/base.css';
import './styles/card.css';
import './styles/app.css';

import { HomePage } from './components/HomePage';
import { AdvisoryCard } from './components/AdvisoryCard';
import { ContextStrip } from './components/ContextStrip';
import { TranscriptConfirm } from './components/TranscriptConfirm';
import { LoginPage, type UserProfileData } from './components/LoginPage';
import { ProfilePage } from './components/ProfilePage';
import { callGroq, callGroqNLU } from './llm';
import {
  translations,
  type Lang,
  localizeLocation,
  localizeStage,
  localizeWeatherCondition,
  calculateStageFromSowingDate
} from './translations';
import {
  AUTH_STORAGE_KEY,
  GUEST_SESSION_KEY,
  clearUserClientCaches,
  createEmptyProfile,
  createGuestProfile,
  fetchAuthenticatedFarmerProfile,
  logChatMessage,
  signOutSupabase,
  syncFarmerProfile
} from './supabase';
import { fetchLiveWeather, type WeatherData } from './weather';
import { Capacitor } from '@capacitor/core';

function isMobileApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if ((window.navigator as any).standalone) return true;
  return false;
}

class GroqNLUPort implements NLUPort {
  async extractIntent(utterance: string): Promise<any> {
    return await callGroqNLU(utterance);
  }
}

function parseMarkdown(text: string): React.ReactNode[] {
  const sanitized = text.replace(/<[^>]*>?/gm, '');
  const lines = sanitized.split('\n');
  const elements: React.ReactNode[] = [];

  lines.forEach((line, li) => {
    if (li > 0) elements.push(<br key={`br-${li}`} />);
    let heading: React.ReactNode | null = null;
    if (line.startsWith('### ')) heading = <h3 key={`h-${li}`}>{parseBold(line.slice(4))}</h3>;
    else if (line.startsWith('## ')) heading = <h2 key={`h-${li}`}>{parseBold(line.slice(3))}</h2>;
    else if (line.startsWith('# ')) heading = <h1 key={`h-${li}`}>{parseBold(line.slice(2))}</h1>;

    if (heading) elements.push(heading);
    else if (line.startsWith('- ')) elements.push(<span key={`li-${li}`} style={{ display: 'block', paddingLeft: '8px' }}>{'• '}{parseBold(line.slice(2))}</span>);
    else if (line.startsWith('*') && line.endsWith('*') && !line.startsWith('**')) elements.push(<em key={`em-${li}`}>{line.slice(1, -1)}</em>);
    else elements.push(<span key={`s-${li}`}>{parseBold(line)}</span>);
  });
  return elements;
}

function parseBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

const core = new MaizeAdvisorCore({
  generationEnabled: false,
  generationPort: new MockGeminiPort(),
  nluPort: new GroqNLUPort()
});

// ─── Web Speech API Hook ───
type SpeechLang = 'kn-IN' | 'en-IN';

interface SpeechState {
  isListening: boolean;
  transcript: string;
  interimTranscript: string;
  detectedLang: SpeechLang;
  isSupported: boolean;
  error: string | null;
}

function useSpeechRecognition() {
  const [state, setState] = useState<SpeechState>({
    isListening: false,
    transcript: '',
    interimTranscript: '',
    detectedLang: 'kn-IN',
    isSupported: false,
    error: null,
  });
  const recognitionRef = useRef<any>(null);
  const currentLangRef = useRef<SpeechLang>('kn-IN');

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      setState(s => ({ ...s, isSupported: true }));
    }
  }, []);

  const startListening = useCallback((lang: SpeechLang = 'kn-IN') => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setState(s => ({ ...s, error: 'Speech recognition not supported' }));
      return;
    }
    if (recognitionRef.current) recognitionRef.current.abort();

    const recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    currentLangRef.current = lang;

    recognition.onstart = () => {
      setState(s => ({ ...s, isListening: true, transcript: '', interimTranscript: '', detectedLang: lang, error: null }));
    };

    recognition.onresult = (event: any) => {
      let final = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) final += result[0].transcript;
        else interim += result[0].transcript;
      }
      setState(s => ({ ...s, transcript: final, interimTranscript: interim }));
    };

    recognition.onerror = (event: any) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setState(s => ({ ...s, error: event.error, isListening: false }));
      }
    };

    recognition.onend = () => setState(s => ({ ...s, isListening: false }));
    recognitionRef.current = recognition;
    recognition.start();
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) recognitionRef.current.stop();
  }, []);

  const setLanguage = useCallback((lang: SpeechLang) => {
    currentLangRef.current = lang;
    setState(s => ({ ...s, detectedLang: lang }));
  }, []);

  const toggleLang = useCallback(() => {
    const newLang: SpeechLang = currentLangRef.current === 'kn-IN' ? 'en-IN' : 'kn-IN';
    currentLangRef.current = newLang;
    setState(s => ({ ...s, detectedLang: newLang }));
    return newLang;
  }, []);

  return { ...state, startListening, stopListening, toggleLang, setLanguage };
}

// ─── Message Types ───
interface Message {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: Date;
  followUps?: string[];
  advisory?: any;
  isTranscript?: boolean;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // Remember login for 30 days

function hasValidSession(profile: UserProfileData): boolean {
  if (!profile.isLoggedIn || profile.isGuest || !profile.farmerId) return false;
  if (profile.loginExpiresAt && Date.now() > profile.loginExpiresAt) return false;
  return true;
}

export default function App() {
  const [userProfile, setUserProfile] = useState<UserProfileData>(() => {
    try {
      const savedAuth = localStorage.getItem(AUTH_STORAGE_KEY);
      if (savedAuth) {
        const parsed = JSON.parse(savedAuth);
        if (parsed && typeof parsed === 'object') {
          if (parsed.farmerId === 'f_001' && parsed.phone === '9876543210') {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          } else if (hasValidSession(parsed)) {
            return { ...parsed, isGuest: false };
          } else {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          }
        }
      }
      const savedGuest = sessionStorage.getItem(GUEST_SESSION_KEY);
      if (savedGuest) {
        const parsedGuest = JSON.parse(savedGuest);
        if (parsedGuest && typeof parsedGuest === 'object' && parsedGuest.isGuest) {
          return { ...createGuestProfile(), ...parsedGuest, isLoggedIn: false, isGuest: true };
        }
      }
    } catch {}
    return createEmptyProfile();
  });

  const isAuthenticated = Boolean(userProfile.isLoggedIn && !userProfile.isGuest && userProfile.farmerId);
  const isGuestMode = Boolean(!isAuthenticated && userProfile.isGuest);
  const hasAppAccess = isAuthenticated || isGuestMode;

  const [activeTab, setActiveTab] = useState<'home' | 'chat' | 'profile' | 'login'>(() => {
    // Open Login on first visit/launch; restore Home only for valid authenticated or active guest sessions.
    if (hasValidSession(userProfile) || userProfile.isGuest) {
      return 'home';
    }
    return 'login';
  });

  const [isProfileLoading, setIsProfileLoading] = useState(false);

  const [uiLang, setUiLang] = useState<Lang>('kn');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('holamaatu_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {}
    return 'light';
  });
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isReady, setIsReady] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastAdvisoryRef = useRef<any>(null);

  const [appState, setAppState] = useState({
    sessionId: 'web-session',
    turnIndex: 0,
    previousAdvisory: null as any,
    pendingIntent: undefined as string | undefined,
    farmerId: userProfile.farmerId || 'f_guest',
    location: userProfile.location || 'Dharwad',
    stage: userProfile.stage || 'Sowing',
    weatherFeatures: { dToday: 60, forecastRain72h: 0 },
    lang: 'kn' as Lang
  });

  // Keep appState.lang in sync with uiLang
  useEffect(() => {
    setAppState(prev => ({ ...prev, lang: uiLang }));
  }, [uiLang]);

  // Apply light/dark theme to root element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('holamaatu_theme', theme);
    } catch {}
  }, [theme]);

  const speech = useSpeechRecognition();
  const t = translations[uiLang];

  const refreshWeather = useCallback(async () => {
    setIsRefreshingWeather(true);
    try {
      const data = await fetchLiveWeather('Dharwad');
      setWeatherData(data);
      setAppState(prev => ({
        ...prev,
        weatherFeatures: {
          ...prev.weatherFeatures,
          forecastRain72h: data.forecastRain72h
        }
      }));
    } finally {
      setIsRefreshingWeather(false);
    }
  }, []);

  // Fetch real-time Dharwad weather data
  useEffect(() => {
    refreshWeather();
  }, [refreshWeather]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    core.initialize().then(() => setIsReady(true));

    // Verify authenticated user profile with Supabase only when a valid authenticated session exists
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && hasValidSession(parsed)) {
          setIsProfileLoading(true);
          fetchAuthenticatedFarmerProfile(parsed.farmerId)
            .then(fresh => {
              if (fresh) {
                const updated: UserProfileData = {
                  ...fresh,
                  isLoggedIn: true,
                  isGuest: false,
                  loginExpiresAt: parsed.loginExpiresAt || (Date.now() + SESSION_TTL_MS),
                };
                setUserProfile(updated);
                localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
              }
            })
            .finally(() => setIsProfileLoading(false));
        } else {
          localStorage.removeItem(AUTH_STORAGE_KEY);
        }
      }
    } catch {}
  }, []);

  // Route protection: redirect unauthenticated non-guest visitors back to Login
  useEffect(() => {
    if (!hasAppAccess && activeTab !== 'login') {
      setActiveTab('login');
    }
  }, [hasAppAccess, activeTab]);

  // Sync user profile changes to appState
  useEffect(() => {
    setAppState(prev => ({
      ...prev,
      farmerId: userProfile.farmerId,
      location: userProfile.location,
      stage: userProfile.stage,
    }));
  }, [userProfile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  useEffect(() => {
    if (speech.transcript && !speech.isListening) {
      handleSend(speech.transcript, true);
    }
  }, [speech.transcript, speech.isListening]);

  useEffect(() => {
    if (speech.isListening && speech.interimTranscript) {
      setInput(speech.interimTranscript);
    }
  }, [speech.interimTranscript, speech.isListening]);

  const handleSend = async (text?: string, isFromSpeech = false) => {
    const msg = (text || input).trim();
    if (!msg || !isReady || isThinking) return;

    const userMsg: Message = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: msg,
      timestamp: new Date(),
      isTranscript: isFromSpeech
    };
    setMessages(m => [...m, userMsg]);
    setInput('');
    setIsThinking(true);

    // Persist user interaction to Supabase asynchronously
    logChatMessage(userProfile.farmerId, 'user', msg);

    const currentState = {
      ...appState,
      turnIndex: appState.turnIndex + 1,
      lang: uiLang,
      previousAdvisory: appState.previousAdvisory || lastAdvisoryRef.current
    };

    try {
      const botRes = await core.processUtterance(msg, currentState);
      if (botRes.advisory) {
        lastAdvisoryRef.current = botRes.advisory;
        currentState.previousAdvisory = botRes.advisory;
      }
      setAppState(currentState);

      let followUps = botRes.advisory?.suggestedFollowUps || [];
      if (!botRes.advisory && botRes.text) {
        if (botRes.text.includes('Which district') || botRes.text.includes('stage') || botRes.text.includes('ಯಾವ ತಾಲೂಕು')) {
           followUps = uiLang === 'kn' ? ['ಧಾರವಾಡ', 'ಹುಬ್ಬಳ್ಳಿ', '30 ದಿನಗಳು', 'ಬಿತ್ತನೆ ಹಂತ'] : ['Dharwad', 'Hubli', '30 days', 'Sowing'];
        } else {
           followUps = uiLang === 'kn' ? ['ನೀರಾವರಿ', 'ಕೀಟ ನಿಯಂತ್ರಣ', 'ರಸಗೊಬ್ಬರ ಪ್ರಮಾಣ'] : ['Irrigation', 'Pest Control', 'Fertilizer'];
        }
      } else if (uiLang === 'kn' && followUps.length > 0) {
        const knMap: Record<string, string> = {
          'Why?': 'ಏಕೆ ಈ ಸಲಹೆ?',
          'What if it rains?': 'ಮಳೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?',
          'Alternative?': 'ಪರ್ಯಾಯ ಕ್ರಮ ಯಾವುದು?'
        };
        followUps = followUps.map(fu => knMap[fu] || fu);
      }

      // Keep deterministic Kannada rule engine explanation for why/consequence/alternative
      let finalBotText = botRes.text;
      const isScientificExplanation = botRes.text?.startsWith('💡') || msg.toLowerCase().includes('ಏಕೆ') || msg.toLowerCase().includes('ಯಾಕೆ') || msg.toLowerCase().includes('why') || msg.toLowerCase().includes('reason');

      if (!isScientificExplanation) {
        try {
          const history = messages.map(m => ({ role: m.sender, text: m.text }));
          const ctxStr = botRes.advisory ? JSON.stringify(botRes.advisory) : (botRes.text || null);
          const llmResponse = await callGroq(history, msg, ctxStr, uiLang);
          if (llmResponse) {
            finalBotText = llmResponse;
          }
        } catch (err) {
          console.warn('Groq LLM failed, falling back to rule engine text', err);
        }
      }

      const botMsg: Message = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: finalBotText,
        timestamp: new Date(),
        followUps,
        advisory: botRes.advisory
      };
      setMessages(m => [...m, botMsg]);

      // Persist bot advisory to Supabase asynchronously
      logChatMessage(userProfile.farmerId, 'bot', finalBotText, botRes.advisory);
    } catch {
      setMessages(m => [
        ...m,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          text: uiLang === 'kn' ? 'ಕ್ಷಮಿಸಿ, ದೋಷವೊಂದು ಸಂಭವಿಸಿದೆ.' : 'Sorry, something went wrong.',
          timestamp: new Date(),
        },
      ]);
    }
    setIsThinking(false);
  };

  const handleMicToggle = () => {
    const targetLang: SpeechLang = uiLang === 'kn' ? 'kn-IN' : 'en-IN';
    if (speech.isListening) {
      speech.stopListening();
    } else {
      speech.startListening(targetLang);
    }
  };

  const handleLangSelect = (nextLang: Lang) => {
    setUiLang(nextLang);
    speech.setLanguage(nextLang === 'kn' ? 'kn-IN' : 'en-IN');
  };

  const handleLoginSuccess = async (updatedUser: UserProfileData) => {
    setIsProfileLoading(true);
    try {
      sessionStorage.removeItem(GUEST_SESSION_KEY);
      const rememberedUser: UserProfileData = {
        ...updatedUser,
        isLoggedIn: true,
        isGuest: false,
        loginExpiresAt: Date.now() + SESSION_TTL_MS,
      };
      setMessages([]);
      lastAdvisoryRef.current = null;
      setUserProfile(rememberedUser);
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(rememberedUser));
      setAppState(prev => ({
        ...prev,
        turnIndex: 0,
        previousAdvisory: null,
        pendingIntent: undefined,
        farmerId: rememberedUser.farmerId,
        location: rememberedUser.location,
        stage: rememberedUser.stage,
      }));
      await syncFarmerProfile(rememberedUser);
      setActiveTab('home');
    } finally {
      setIsProfileLoading(false);
    }
  };

  const handleContinueGuest = async () => {
    await signOutSupabase();
    clearUserClientCaches();
    const freshGuest = createGuestProfile();
    sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(freshGuest));
    setMessages([]);
    lastAdvisoryRef.current = null;
    setUserProfile(freshGuest);
    setAppState(prev => ({
      ...prev,
      turnIndex: 0,
      previousAdvisory: null,
      pendingIntent: undefined,
      farmerId: freshGuest.farmerId,
      location: freshGuest.location,
      stage: freshGuest.stage,
    }));
    setActiveTab('home');
  };

  const persistActiveProfile = async (updatedUser: UserProfileData) => {
    setUserProfile(updatedUser);
    if (updatedUser.isGuest || !updatedUser.isLoggedIn) {
      sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify({ ...updatedUser, isGuest: true, isLoggedIn: false }));
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updatedUser));
      await syncFarmerProfile(updatedUser);
    }
  };

  const handleUpdateProfile = async (updatedUser: UserProfileData) => {
    await persistActiveProfile(updatedUser);
  };

  const handleUpdateStage = (newStage: string) => {
    const updatedUser = { ...userProfile, stage: newStage };
    persistActiveProfile(updatedUser);
    setAppState(prev => ({ ...prev, stage: newStage }));
  };

  const handleUpdateSowingDate = (newDate: string) => {
    const calc = calculateStageFromSowingDate(newDate);
    const updatedUser = { ...userProfile, sowingDate: newDate, stage: calc.stageKey };
    persistActiveProfile(updatedUser);
    setAppState(prev => ({ ...prev, stage: calc.stageKey }));
  };

  const handleAskFromHome = (query: string) => {
    setActiveTab('chat');
    setTimeout(() => {
      handleSend(query);
    }, 150);
  };

  const handleLogout = async () => {
    await signOutSupabase();
    clearUserClientCaches();
    const blank = createEmptyProfile();
    setUserProfile(blank);
    setMessages([]);
    lastAdvisoryRef.current = null;
    setAppState(prev => ({
      ...prev,
      turnIndex: 0,
      previousAdvisory: null,
      pendingIntent: undefined,
      farmerId: '',
      location: 'Dharwad',
      stage: 'Sowing',
    }));
    setActiveTab('login');
  };

  return (
    <div className="app-root">
      {/* ── App Header ── */}
      <header className="app-header">
        <div className="brand-section" onClick={() => setActiveTab(hasAppAccess ? 'home' : 'login')}>
          <div className="brand-logo">🌾</div>
          <div>
            <div className="brand-title">{t.appTitle}</div>
            <div className="brand-subtitle">
              <i
                className={isOnline ? "ti ti-wifi" : "ti ti-wifi-off"}
                style={{ color: isOnline ? '#4caf50' : '#ffa726', marginRight: '4px' }}
              />
              {isOnline ? (isReady ? t.subtitle : t.loading) : t.offlineStatus}
            </div>
          </div>
        </div>

        <div className="nav-controls">
          {hasAppAccess && (
            <div className="nav-tabs-desktop">
              <button
                className={`nav-tab-btn ${activeTab === 'home' ? 'active' : ''}`}
                onClick={() => setActiveTab('home')}
              >
                <i className="ti ti-home" />
                {t.navHome}
              </button>
              <button
                className={`nav-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
                onClick={() => setActiveTab('chat')}
              >
                <i className="ti ti-message-dots" />
                {t.navChat}
              </button>
              <button
                className={`nav-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
                onClick={() => setActiveTab('profile')}
              >
                <i className="ti ti-user" />
                {t.navProfile}
              </button>
              {isAuthenticated ? (
                <button
                  className="nav-tab-btn nav-logout-btn"
                  onClick={handleLogout}
                  title={t.navLogout}
                >
                  <i className="ti ti-logout" />
                  <span>{t.navLogout}</span>
                </button>
              ) : (
                <button
                  className="nav-tab-btn"
                  onClick={() => setActiveTab('login')}
                >
                  <i className="ti ti-login" />
                  {t.navLogin}
                </button>
              )}
            </div>
          )}

          <button
            onClick={() => setTheme(tMode => tMode === 'dark' ? 'light' : 'dark')}
            className="theme-toggle-btn"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle Dark Mode"
          >
            <i className={`ti ${theme === 'dark' ? 'ti-sun' : 'ti-moon'}`} />
          </button>

          <div className="lang-segmented" role="group" aria-label="Language switcher">
            <button
              type="button"
              onClick={() => handleLangSelect('kn')}
              className={`lang-seg-btn ${uiLang === 'kn' ? 'active' : ''}`}
              aria-pressed={uiLang === 'kn'}
            >
              ಕನ್ನಡ
            </button>
            <button
              type="button"
              onClick={() => handleLangSelect('en')}
              className={`lang-seg-btn ${uiLang === 'en' ? 'active' : ''}`}
              aria-pressed={uiLang === 'en'}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      {/* ── Context Strip ── */}
      {hasAppAccess && activeTab === 'chat' && <ContextStrip profile={appState} lang={uiLang} />}

      {/* ── App Body ── */}
      <div className="app-body">
        <div className="main-view-container">
          {/* HOME VIEW */}
          {hasAppAccess && activeTab === 'home' && !isProfileLoading && (
            <HomePage
              user={userProfile}
              lang={uiLang}
              onNavigate={(tab) => setActiveTab(tab)}
              onAskTopic={handleAskFromHome}
              onUpdateStage={handleUpdateStage}
              onUpdateSowingDate={handleUpdateSowingDate}
              weatherData={weatherData}
              onRefreshWeather={() => refreshWeather()}
              isRefreshingWeather={isRefreshingWeather}
            />
          )}

          {/* LOGIN VIEW (Protected: always shown when unauthenticated/not guest) */}
          {(activeTab === 'login' || !hasAppAccess) && (
            <LoginPage
              lang={uiLang}
              onLogin={handleLoginSuccess}
              onContinueGuest={handleContinueGuest}
            />
          )}

          {/* PROFILE VIEW */}
          {hasAppAccess && activeTab === 'profile' && !isProfileLoading && (
            <ProfilePage
              user={userProfile}
              lang={uiLang}
              onUpdateProfile={handleUpdateProfile}
              onLogout={handleLogout}
              onGoToLogin={() => setActiveTab('login')}
              weatherFeatures={appState.weatherFeatures}
            />
          )}

          {/* PROFILE LOADING STATE (prevents flashing stale profile while switching users) */}
          {hasAppAccess && isProfileLoading && activeTab !== 'chat' && (
            <div className="profile-loading-screen">
              <i className="ti ti-loader spin-icon" />
              <span>{uiLang === 'kn' ? 'ಪ್ರೊಫೈಲ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading profile...'}</span>
            </div>
          )}

          {/* CHAT VIEW */}
          {hasAppAccess && activeTab === 'chat' && (
            <div className="chat-container">
              <div className="messages-list">
                {messages.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>
                    <div style={{ fontSize: '48px', marginBottom: '12px' }}>🌱</div>
                    <p style={{ fontSize: '15px', maxWidth: '360px', margin: '0 auto', lineHeight: '1.6' }}>
                      {t.noMessagesYet}
                    </p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '20px' }}>
                      {['Neeru hakbeka?', 'Pest control', 'Dharwad weather', 'Fertilizer dose'].map((q) => (
                        <button
                          key={q}
                          onClick={() => handleSend(q)}
                          style={{
                            background: 'var(--surface-sunk)',
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-pill)',
                            padding: '8px 14px',
                            cursor: 'pointer',
                            color: 'var(--text-secondary)',
                            fontSize: '13px'
                          }}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m, index) => (
                  <React.Fragment key={m.id}>
                    {m.sender === 'user' ? (
                      <div className="chat-msg-user" lang={uiLang} data-lang={uiLang}>
                        {m.text}
                      </div>
                    ) : (
                      <div className="chat-msg-bot">
                        {index > 0 && messages[index - 1].sender === 'user' && messages[index - 1].isTranscript && (
                          <TranscriptConfirm
                            text={messages[index - 1].text}
                            onEdit={() => setInput(messages[index - 1].text)}
                            lang={uiLang}
                          />
                        )}

                        {m.text && (
                          <div className="chat-bubble-bot" lang={uiLang} data-lang={uiLang}>
                            {parseMarkdown(m.text)}
                          </div>
                        )}

                        {m.advisory && (
                          <AdvisoryCard advisory={m.advisory} lang={uiLang} />
                        )}

                        {m.followUps && m.followUps.length > 0 && (
                          <div className="chat-followup-chips">
                            {m.followUps.map((fu, i) => (
                              <button key={i} onClick={() => handleSend(fu)} className="chip-btn">
                                {fu}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                ))}

                {isThinking && (
                  <div style={{ alignSelf: 'flex-start', padding: '14px 18px', background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-card)' }}>
                    <span style={{ letterSpacing: '3px', color: 'var(--text-muted)', fontWeight: 'bold' }}>••• {t.thinking}</span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              <div className="chat-input-area">
                <form className="chat-form" onSubmit={(e) => { e.preventDefault(); handleSend(); }}>
                  <input
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={t.chatPlaceholder}
                    disabled={!isReady || isThinking}
                    className="chat-input-field"
                  />
                  {speech.isSupported && (
                    <button
                      type="button"
                      onClick={handleMicToggle}
                      title={speech.isListening ? 'Stop mic' : 'Start voice input'}
                      aria-label="Voice Input"
                      className={`btn-icon-circle ${speech.isListening ? 'mic-active' : ''}`}
                    >
                      {speech.isListening ? <i className="ti ti-player-stop" /> : <i className="ti ti-microphone" />}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!input.trim() || !isReady || isThinking}
                    aria-label="Send Message"
                    className={`btn-icon-circle ${input.trim() ? 'send-active' : ''}`}
                  >
                    <i className="ti ti-send" />
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Sidebar Widget — Shown ONLY in Advisor Chat (never on Login, Create Account, Home, or Profile) */}
        {hasAppAccess && activeTab === 'chat' && (
          <aside className="desktop-sidebar">
            <div className="side-widget">
              <h4><i className="ti ti-user-check" style={{ color: '#059669' }} /> {t.sidebarProfileTitle}</h4>
              <p style={{ margin: '0 0 6px', fontWeight: 700 }}>
                {isGuestMode
                  ? (userProfile.name || (uiLang === 'kn' ? 'ಅತಿಥಿ ಮೋಡ್' : 'Guest Mode'))
                  : (userProfile.name || (uiLang === 'kn' ? 'ರೈತರು' : 'Farmer'))}
              </p>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
                📍 {localizeLocation(userProfile.location || 'Dharwad', uiLang)} • 🌽 {localizeStage(userProfile.stage, uiLang)}
              </p>
              <button
                onClick={() => setActiveTab('profile')}
                className="btn-secondary"
                style={{ width: '100%', marginTop: '12px', padding: '8px 12px', fontSize: '12px' }}
              >
                {t.navProfile}
              </button>
            </div>

            {weatherData && (
              <div className="side-widget">
                <h4><i className="ti ti-cloud-storm" style={{ color: '#0284c7' }} /> {t.sidebarLiveWeather} ({localizeLocation(weatherData.location, uiLang)})</h4>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '8px 0' }}>
                  <img src={weatherData.conditionIcon} alt="" style={{ width: '42px', height: '42px' }} />
                  <div>
                    <div style={{ fontSize: '22px', fontWeight: 800 }}>{weatherData.tempC}°C</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {localizeWeatherCondition(weatherData.conditionText, uiLang)}
                    </div>
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  🌧️ {t.sidebar72hRain}: <strong>{weatherData.forecastRain72h} mm</strong> • 💧 {weatherData.humidity}% {t.humidityLabel}
                </p>
              </div>
            )}

            <div className="side-widget">
              <h4><i className="ti ti-bulb-filled" style={{ color: '#f59e0b' }} /> {t.homeTipsTitle}</h4>
              <ul>
                {t.sidebarTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>

      {/* ── Mobile Navigation Bar (Hidden on Login/Create Account) ── */}
      {hasAppAccess && (
        <nav className="mobile-nav-bar">
          <button
            className={`mobile-nav-item ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => setActiveTab('home')}
          >
            <i className="ti ti-home" />
            <span>{t.navHome}</span>
          </button>

          <button
            className={`mobile-nav-item ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            <i className="ti ti-message-dots" />
            <span>{t.navChat}</span>
          </button>

          <button
            className={`mobile-nav-item ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <i className="ti ti-user" />
            <span>{t.navProfile}</span>
          </button>

          {isAuthenticated ? (
            <button
              className="mobile-nav-item"
              onClick={handleLogout}
            >
              <i className="ti ti-logout" />
              <span>{t.navLogout}</span>
            </button>
          ) : (
            <button
              className="mobile-nav-item"
              onClick={() => setActiveTab('login')}
            >
              <i className="ti ti-login" />
              <span>{t.navLogin}</span>
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
