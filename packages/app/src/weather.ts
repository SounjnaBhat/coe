/**
 * Weather service for Dharwad and North Karnataka districts.
 * Primary: Open-Meteo (exact district coordinates, Asia/Kolkata timezone, no key expiry).
 * Fallback: WeatherAPI -> localStorage cache -> baseline default.
 */

export interface WeatherForecastDay {
  date: string;
  maxTempC: number;
  minTempC: number;
  rainMm: number;
  rainChance: number;
  conditionText: string;
  conditionIcon: string;
}

export interface WeatherData {
  location: string;
  tempC: number;
  conditionText: string;
  conditionIcon: string;
  humidity: number;
  windKph: number;
  forecastRain72h: number; // Sum of rainfall (mm) over next 72 hours
  forecastDays: WeatherForecastDay[];
  lastUpdated?: string;
  source?: 'live' | 'cached' | 'offline';
}

const DISTRICT_COORDS: Record<string, { name: string; lat: number; lon: number }> = {
  dharwad: { name: 'Dharwad', lat: 15.4589, lon: 75.0078 },
  hubli: { name: 'Hubli', lat: 15.3647, lon: 75.1240 },
  hubballi: { name: 'Hubli', lat: 15.3647, lon: 75.1240 },
  belagavi: { name: 'Belagavi', lat: 15.8497, lon: 74.4977 },
  belgaum: { name: 'Belagavi', lat: 15.8497, lon: 74.4977 },
  haveri: { name: 'Haveri', lat: 14.7951, lon: 75.3991 },
  gadag: { name: 'Gadag', lat: 15.4315, lon: 75.6355 },
};

const DEFAULT_WEATHER: WeatherData = {
  location: 'Dharwad',
  tempC: 28,
  conditionText: 'Partly Cloudy',
  conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/116.png',
  humidity: 55,
  windKph: 12,
  forecastRain72h: 0,
  forecastDays: [
    { date: 'Today', maxTempC: 30, minTempC: 21, rainMm: 0, rainChance: 10, conditionText: 'Partly Cloudy', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/116.png' },
    { date: 'Tomorrow', maxTempC: 31, minTempC: 22, rainMm: 0, rainChance: 15, conditionText: 'Sunny', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/113.png' },
    { date: 'Day 3', maxTempC: 29, minTempC: 21, rainMm: 0, rainChance: 20, conditionText: 'Cloudy', conditionIcon: 'https://cdn.weatherapi.com/weather/64x64/day/119.png' }
  ],
  source: 'offline'
};

function mapWmoCode(code: number, isDay = true): { text: string; icon: string } {
  const tod = isDay ? 'day' : 'night';
  if (code === 0) {
    return {
      text: isDay ? 'Sunny' : 'Clear',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/113.png`
    };
  }
  if (code === 1 || code === 2) {
    return {
      text: 'Partly Cloudy',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/116.png`
    };
  }
  if (code === 3) {
    return {
      text: 'Cloudy',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/119.png`
    };
  }
  if (code === 45 || code === 48) {
    return {
      text: 'Fog',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/248.png`
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      text: 'Light Drizzle',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/266.png`
    };
  }
  if (code === 61 || code === 80) {
    return {
      text: 'Light Rain',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/296.png`
    };
  }
  if (code === 63 || code === 81) {
    return {
      text: 'Moderate Rain',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/302.png`
    };
  }
  if (code === 65 || code === 66 || code === 67 || code === 82) {
    return {
      text: 'Heavy Rain',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/308.png`
    };
  }
  if (code >= 95) {
    return {
      text: 'Thundery Outbreaks Possible',
      icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/200.png`
    };
  }
  return {
    text: 'Partly Cloudy',
    icon: `https://cdn.weatherapi.com/weather/64x64/${tod}/116.png`
  };
}

function formatUpdatedTime(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

async function fetchFromOpenMeteo(cleanLoc: string): Promise<WeatherData | null> {
  const coords = DISTRICT_COORDS[cleanLoc.toLowerCase()];
  if (!coords) return null;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
    `&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
    `&timezone=Asia%2FKolkata&forecast_days=3`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  if (!data?.current || !data?.daily?.time) return null;

  const isDay = data.current.is_day !== 0;
  const currentMapped = mapWmoCode(Number(data.current.weather_code ?? 2), isDay);

  const times: string[] = data.daily.time || [];
  const forecastDays: WeatherForecastDay[] = times.slice(0, 3).map((dateStr: string, i: number) => {
    const code = Number(data.daily.weather_code?.[i] ?? 2);
    const mapped = mapWmoCode(code, true);
    return {
      date: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dateStr,
      maxTempC: Math.round(Number(data.daily.temperature_2m_max?.[i] ?? 30)),
      minTempC: Math.round(Number(data.daily.temperature_2m_min?.[i] ?? 20)),
      rainMm: Math.round(Number(data.daily.precipitation_sum?.[i] ?? 0) * 10) / 10,
      rainChance: Math.round(Number(data.daily.precipitation_probability_max?.[i] ?? 0)),
      conditionText: mapped.text,
      conditionIcon: mapped.icon
    };
  });

  const totalRain72h = forecastDays.reduce((sum, d) => sum + d.rainMm, 0);

  return {
    location: coords.name,
    tempC: Math.round(Number(data.current.temperature_2m ?? 28)),
    conditionText: currentMapped.text,
    conditionIcon: currentMapped.icon,
    humidity: Math.round(Number(data.current.relative_humidity_2m ?? 50)),
    windKph: Math.round(Number(data.current.wind_speed_10m ?? 10)),
    forecastRain72h: Math.round(totalRain72h * 10) / 10,
    forecastDays,
    lastUpdated: formatUpdatedTime(),
    source: 'live'
  };
}

async function fetchFromWeatherAPI(cleanLoc: string): Promise<WeatherData | null> {
  const apiKey = (import.meta.env.VITE_WEATHER_API_KEY || '').trim();
  if (!apiKey) return null;

  const queryLoc = `${cleanLoc}, Karnataka, India`;
  const url = `https://api.weatherapi.com/v1/forecast.json?key=${apiKey}&q=${encodeURIComponent(queryLoc)}&days=3&aqi=no&alerts=no`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  const forecastDays: WeatherForecastDay[] = (data.forecast?.forecastday || []).map((fd: any, i: number) => ({
    date: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fd.date,
    maxTempC: Math.round(fd.day.maxtemp_c),
    minTempC: Math.round(fd.day.mintemp_c),
    rainMm: Number(fd.day.totalprecip_mm || 0),
    rainChance: Number(fd.day.daily_chance_of_rain || 0),
    conditionText: fd.day.condition.text,
    conditionIcon: fd.day.condition.icon.startsWith('http') ? fd.day.condition.icon : `https:${fd.day.condition.icon}`
  }));

  const totalRain72h = forecastDays.reduce((sum, d) => sum + d.rainMm, 0);

  return {
    location: data.location?.name || cleanLoc,
    tempC: Math.round(data.current?.temp_c ?? 28),
    conditionText: data.current?.condition?.text || 'Clear',
    conditionIcon: data.current?.condition?.icon?.startsWith('http')
      ? data.current.condition.icon
      : `https:${data.current?.condition?.icon || '//cdn.weatherapi.com/weather/64x64/day/113.png'}`,
    humidity: data.current?.humidity ?? 60,
    windKph: Math.round(data.current?.wind_kph ?? 10),
    forecastRain72h: Math.round(totalRain72h * 10) / 10,
    forecastDays,
    lastUpdated: formatUpdatedTime(),
    source: 'live'
  };
}

export async function fetchLiveWeather(location = 'Dharwad'): Promise<WeatherData> {
  const cleanLoc = location.replace(/\(.*\)/g, '').trim() || 'Dharwad';
  const cacheKey = `weather_v2_${cleanLoc.toLowerCase()}`;

  try {
    const primary = await fetchFromOpenMeteo(cleanLoc);
    if (primary) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ data: primary, savedAt: Date.now() }));
      } catch {}
      return primary;
    }
  } catch (err) {
    console.warn('Open-Meteo fetch failed, trying WeatherAPI fallback:', err);
  }

  try {
    const secondary = await fetchFromWeatherAPI(cleanLoc);
    if (secondary) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ data: secondary, savedAt: Date.now() }));
      } catch {}
      return secondary;
    }
  } catch (err) {
    console.warn('WeatherAPI fetch failed, using cached weather:', err);
  }

  try {
    const cachedRaw = localStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed?.data) {
        return { ...parsed.data, source: 'cached' };
      }
    }
  } catch {}

  return { ...DEFAULT_WEATHER, location: cleanLoc };
}
