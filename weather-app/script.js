"use strict";

const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

// WMO weather codes -> label, icon, theme
const CODES = {
  0: ["Clear sky", "☀️", "clear"], 1: ["Mainly clear", "🌤️", "clear"],
  2: ["Partly cloudy", "⛅", "cloud"], 3: ["Overcast", "☁️", "cloud"],
  45: ["Fog", "🌫️", "fog"], 48: ["Freezing fog", "🌫️", "fog"],
  51: ["Light drizzle", "🌦️", "rain"], 53: ["Drizzle", "🌦️", "rain"], 55: ["Heavy drizzle", "🌧️", "rain"],
  56: ["Freezing drizzle", "🌧️", "rain"], 57: ["Freezing drizzle", "🌧️", "rain"],
  61: ["Light rain", "🌦️", "rain"], 63: ["Rain", "🌧️", "rain"], 65: ["Heavy rain", "🌧️", "rain"],
  66: ["Freezing rain", "🌧️", "rain"], 67: ["Freezing rain", "🌧️", "rain"],
  71: ["Light snow", "🌨️", "snow"], 73: ["Snow", "🌨️", "snow"], 75: ["Heavy snow", "❄️", "snow"],
  77: ["Snow grains", "❄️", "snow"],
  80: ["Light showers", "🌦️", "rain"], 81: ["Showers", "🌧️", "rain"], 82: ["Violent showers", "⛈️", "rain"],
  85: ["Snow showers", "🌨️", "snow"], 86: ["Heavy snow showers", "🌨️", "snow"],
  95: ["Thunderstorm", "⛈️", "storm"], 96: ["Thunderstorm, hail", "⛈️", "storm"], 99: ["Severe thunderstorm", "⛈️", "storm"],
};
const info = (code) => CODES[code] || ["Unknown", "🌡️", "cloud"];

const $ = (id) => document.getElementById(id);
const el = {
  form: $("search-form"), input: $("city-input"), locate: $("locate-btn"),
  status: $("status"), weather: $("weather"), recent: $("recent"), forecast: $("forecast"),
  unitBtns: document.querySelectorAll(".unit-toggle button"),
};

const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } },
};

let unit = store.get("wx-unit", "c");
let current = null; // { place, data }

const toUnit = (c) => Math.round(unit === "c" ? c : c * 9 / 5 + 32);

function setStatus(msg, isError = false) {
  el.status.textContent = msg;
  el.status.classList.toggle("error", isError);
}

async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function findCity(name) {
  const data = await getJSON(`${GEO_URL}?name=${encodeURIComponent(name)}&count=1&language=en&format=json`);
  if (!data.results || !data.results.length) throw new Error(`No city found for "${name}". Check the spelling and try again.`);
  const r = data.results[0];
  return { name: r.name, region: [r.admin1, r.country].filter(Boolean).join(", "), lat: r.latitude, lon: r.longitude };
}

async function getWeather(place) {
  const params = new URLSearchParams({
    latitude: place.lat, longitude: place.lon, timezone: "auto", forecast_days: 5,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,surface_pressure,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
  });
  return getJSON(`${WEATHER_URL}?${params}`);
}

async function load(place) {
  setStatus("Loading weather…");
  try {
    const data = await getWeather(place);
    current = { place, data };
    store.set("wx-last", place);
    addRecent(place);
    render();
    setStatus("");
  } catch (err) {
    const offline = err.name === "AbortError" || err instanceof TypeError;
    setStatus(offline ? "Couldn't reach the weather service. Check your connection and try again." : err.message, true);
  }
}

async function searchCity(name) {
  setStatus(`Searching for ${name}…`);
  try {
    await load(await findCity(name));
  } catch (err) {
    const offline = err.name === "AbortError" || err instanceof TypeError;
    setStatus(offline ? "Couldn't reach the weather service. Check your connection and try again." : err.message, true);
  }
}

function render() {
  if (!current) return;
  const { place, data } = current;
  const c = data.current, d = data.daily;
  const [label, icon, theme] = info(c.weather_code);

  document.body.dataset.theme = `${theme}-${c.is_day ? "day" : "night"}`;
  $("place-name").textContent = place.name;
  $("place-region").textContent = place.region;
  $("temp").textContent = toUnit(c.temperature_2m);
  $("icon").textContent = icon;
  $("condition").textContent = label;
  $("feels").textContent = toUnit(c.apparent_temperature);
  $("hi").textContent = toUnit(d.temperature_2m_max[0]);
  $("lo").textContent = toUnit(d.temperature_2m_min[0]);
  $("humidity").textContent = `${c.relative_humidity_2m}%`;
  $("wind").textContent = `${Math.round(c.wind_speed_10m)} km/h`;
  $("pressure").textContent = `${Math.round(c.surface_pressure)} hPa`;
  $("local-time").textContent = new Date(c.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  el.forecast.innerHTML = "";
  d.time.forEach((day, i) => {
    const li = document.createElement("li");
    const name = i === 0 ? "Today" : new Date(`${day}T12:00`).toLocaleDateString([], { weekday: "short" });
    li.innerHTML = `<div class="day">${name}</div><div class="ico" aria-hidden="true">${info(d.weather_code[i])[1]}</div>` +
      `<div class="range"><b>${toUnit(d.temperature_2m_max[i])}°</b> / ${toUnit(d.temperature_2m_min[i])}°</div>`;
    li.title = info(d.weather_code[i])[0];
    el.forecast.append(li);
  });

  el.weather.hidden = false;
  const t = $("temp").parentElement;
  t.classList.remove("fresh"); void t.offsetWidth; t.classList.add("fresh");
}

/* Recent searches */
function addRecent(place) {
  const list = store.get("wx-recent", []).filter((p) => !(p.name === place.name && p.region === place.region));
  list.unshift(place);
  store.set("wx-recent", list.slice(0, 5));
  renderRecent();
}
function renderRecent() {
  el.recent.innerHTML = "";
  store.get("wx-recent", []).forEach((place) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button"; b.textContent = place.name;
    b.addEventListener("click", () => load(place));
    li.append(b); el.recent.append(li);
  });
}

/* Events */
el.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = el.input.value.trim();
  if (name) searchCity(name);
});

el.locate.addEventListener("click", () => {
  if (!navigator.geolocation) return setStatus("Your browser doesn't support location. Search for a city instead.", true);
  setStatus("Finding your location…");
  navigator.geolocation.getCurrentPosition(
    (pos) => load({ name: "Your location", region: `${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`, lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => setStatus("Location access was denied. Allow it in your browser or search for a city.", true),
    { timeout: 10000 }
  );
});

el.unitBtns.forEach((btn) => btn.addEventListener("click", () => {
  unit = btn.dataset.unit;
  store.set("wx-unit", unit);
  syncUnitButtons();
  render();
}));

function syncUnitButtons() {
  el.unitBtns.forEach((b) => {
    const on = b.dataset.unit === unit;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
}

/* Start */
syncUnitButtons();
renderRecent();
const last = store.get("wx-last", null);
last ? load(last) : searchCity("Chennai");
