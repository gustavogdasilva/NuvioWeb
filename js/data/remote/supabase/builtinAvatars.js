function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg.replace(/\s+/g, " ").trim())}`;
}

function makeAvatarSvg({ bg1, bg2, accent, body }) {
  return svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="35%" r="60%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="200" height="200" rx="28" fill="url(#g)"/>
      <rect width="200" height="200" rx="28" fill="url(#glow)"/>
      ${body}
    </svg>
  `);
}

function smileyEyes(y = 92, color = "#ffffff") {
  return `<circle cx="70" cy="${y}" r="11" fill="${color}"/><circle cx="130" cy="${y}" r="11" fill="${color}"/><circle cx="73" cy="${y - 3}" r="3.5" fill="#0f172a"/><circle cx="133" cy="${y - 3}" r="3.5" fill="#0f172a"/>`;
}

const AVATAR_SPECS = [
  // Movie
  {
    id: "builtin-movie-astronaut",
    displayName: "Astronauta",
    category: "movie",
    bgColor: "#0f172a",
    bg1: "#0f172a",
    bg2: "#1d4ed8",
    accent: "#38bdf8",
    body: `<circle cx="100" cy="104" r="56" fill="#e2e8f0"/><rect x="58" y="72" width="84" height="54" rx="26" fill="#0f172a"/><path d="M68 92c10-12 28-14 46-8" stroke="#38bdf8" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="84" cy="102" r="6" fill="#38bdf8"/><circle cx="116" cy="102" r="6" fill="#38bdf8"/><circle cx="40" cy="44" r="4" fill="#fde047"/><circle cx="164" cy="54" r="3" fill="#fff"/>`
  },
  {
    id: "builtin-movie-noir",
    displayName: "Detetive Noir",
    category: "movie",
    bgColor: "#18181b",
    bg1: "#27272a",
    bg2: "#09090b",
    accent: "#f59e0b",
    body: `<path d="M40 76h120l-14-30H54z" fill="#111827"/><rect x="30" y="72" width="140" height="12" rx="6" fill="#f59e0b"/><circle cx="100" cy="118" r="40" fill="#e5e7eb"/><rect x="64" y="102" width="30" height="14" rx="7" fill="#111827"/><rect x="106" y="102" width="30" height="14" rx="7" fill="#111827"/><rect x="92" y="107" width="16" height="4" fill="#111827"/><path d="M84 136q16 10 32 0" stroke="#111827" stroke-width="6" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-movie-cinema",
    displayName: "Cinephile",
    category: "movie",
    bgColor: "#991b1b",
    bg1: "#dc2626",
    bg2: "#7f1d1d",
    accent: "#fde047",
    body: `<rect x="44" y="54" width="112" height="92" rx="16" fill="#111827"/><path d="M44 74h112" stroke="#fde047" stroke-width="8"/><path d="M62 54l12 20M92 54l12 20M122 54l12 20" stroke="#fde047" stroke-width="6"/><polygon points="88,92 88,128 122,110" fill="#ffffff"/>`
  },
  {
    id: "builtin-movie-hero",
    displayName: "Vigilante",
    category: "movie",
    bgColor: "#1e1b4b",
    bg1: "#4338ca",
    bg2: "#1e1b4b",
    accent: "#f43f5e",
    body: `<circle cx="100" cy="108" r="52" fill="#f8fafc"/><path d="M48 92c16-14 88-14 104 0l-6 26c-20 8-34 2-46-8-12 10-26 16-46 8z" fill="#e11d48"/><polygon points="68,98 88,104 72,110" fill="#fff"/><polygon points="132,98 112,104 128,110" fill="#fff"/><path d="M84 134q16 10 32 0" stroke="#1e1b4b" stroke-width="6" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-movie-popcorn",
    displayName: "Pipoca Retrô",
    category: "movie",
    bgColor: "#b45309",
    bg1: "#f59e0b",
    bg2: "#b45309",
    accent: "#fef08a",
    body: `<circle cx="76" cy="70" r="20" fill="#fef9c3"/><circle cx="100" cy="58" r="22" fill="#fffbeb"/><circle cx="124" cy="70" r="20" fill="#fef08a"/><path d="M58 84h84l-12 72H70z" fill="#ef4444"/><path d="M78 84l6 72M100 84v72M122 84l-6 72" stroke="#ffffff" stroke-width="8"/>${smileyEyes(112, "#111827")}<path d="M88 130q12 10 24 0" stroke="#111827" stroke-width="5" stroke-linecap="round" fill="none"/>`
  },
  // TV / Series
  {
    id: "builtin-tv-crown",
    displayName: "Realeza",
    category: "tv",
    bgColor: "#581c87",
    bg1: "#7e22ce",
    bg2: "#3b0764",
    accent: "#facc15",
    body: `<path d="M46 138l12-62 42 28 42-28 12 62z" fill="#facc15"/><circle cx="58" cy="68" r="9" fill="#fde047"/><circle cx="100" cy="54" r="11" fill="#fde047"/><circle cx="142" cy="68" r="9" fill="#fde047"/><rect x="46" y="136" width="108" height="16" rx="8" fill="#eab308"/>`
  },
  {
    id: "builtin-tv-dragon",
    displayName: "Dragão Rubro",
    category: "tv",
    bgColor: "#7f1d1d",
    bg1: "#b91c1c",
    bg2: "#450a0a",
    accent: "#fb923c",
    body: `<path d="M52 60l24 22-14 14zM148 60l-24 22 14 14z" fill="#fb923c"/><circle cx="100" cy="112" r="46" fill="#dc2626"/><polygon points="74,102 92,110 74,114" fill="#fde047"/><polygon points="126,102 108,110 126,114" fill="#fde047"/><path d="M80 134q20 12 40 0" stroke="#fef08a" stroke-width="6" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-tv-robot",
    displayName: "Androide",
    category: "tv",
    bgColor: "#0f766e",
    bg1: "#14b8a6",
    bg2: "#134e4a",
    accent: "#5eead4",
    body: `<rect x="96" y="34" width="8" height="24" fill="#99f6e4"/><circle cx="100" cy="34" r="9" fill="#2dd4bf"/><rect x="48" y="58" width="104" height="92" rx="22" fill="#e2e8f0"/><rect x="64" y="76" width="72" height="34" rx="12" fill="#0f172a"/><circle cx="84" cy="93" r="8" fill="#2dd4bf"/><circle cx="116" cy="93" r="8" fill="#2dd4bf"/><rect x="78" y="124" width="44" height="10" rx="5" fill="#0f172a"/>`
  },
  {
    id: "builtin-tv-wizard",
    displayName: "Arcano",
    category: "tv",
    bgColor: "#312e81",
    bg1: "#4f46e5",
    bg2: "#1e1b4b",
    accent: "#c084fc",
    body: `<polygon points="100,26 52,96 148,96" fill="#312e81"/><ellipse cx="100" cy="96" rx="64" ry="12" fill="#4f46e5"/><circle cx="100" cy="126" r="34" fill="#e0e7ff"/>${smileyEyes(122, "#1e1b4b")}<path d="M84 140q16 14 32 0" stroke="#4f46e5" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="100" cy="64" r="6" fill="#fde047"/>`
  },
  {
    id: "builtin-tv-neon",
    displayName: "Synthwave",
    category: "tv",
    bgColor: "#831843",
    bg1: "#ec4899",
    bg2: "#4c1d95",
    accent: "#38bdf8",
    body: `<circle cx="100" cy="100" r="52" fill="#fb7185"/><path d="M46 106h108M50 118h100M58 130h84" stroke="#4c1d95" stroke-width="6"/>${smileyEyes(88, "#ffffff")}<path d="M80 124q20 14 40 0" stroke="#ffffff" stroke-width="6" stroke-linecap="round" fill="none"/>`
  },
  // Anime
  {
    id: "builtin-anime-kitsune",
    displayName: "Kitsune",
    category: "anime",
    bgColor: "#9a3412",
    bg1: "#f97316",
    bg2: "#9a3412",
    accent: "#fde68a",
    body: `<polygon points="52,44 84,82 48,94" fill="#fff7ed"/><polygon points="148,44 116,82 152,94" fill="#fff7ed"/><circle cx="100" cy="110" r="48" fill="#fff7ed"/><path d="M68 102l16 8-16 4M132 102l-16 8 16 4" stroke="#dc2626" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M88 132q12 10 24 0" stroke="#dc2626" stroke-width="5" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-anime-samurai",
    displayName: "Samurai",
    category: "anime",
    bgColor: "#111827",
    bg1: "#334155",
    bg2: "#0f172a",
    accent: "#ef4444",
    body: `<path d="M52 54q48 36 96 0" stroke="#facc15" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M52 82h96v34a48 48 0 0 1-96 0z" fill="#1e293b"/><rect x="64" y="96" width="72" height="16" rx="8" fill="#0f172a"/><circle cx="84" cy="104" r="5" fill="#ef4444"/><circle cx="116" cy="104" r="5" fill="#ef4444"/>`
  },
  {
    id: "builtin-anime-mecha",
    displayName: "Mecha Pilot",
    category: "anime",
    bgColor: "#0c4a6e",
    bg1: "#0284c7",
    bg2: "#0c4a6e",
    accent: "#38bdf8",
    body: `<polygon points="100,38 152,78 138,148 62,148 48,78" fill="#f8fafc"/><polygon points="62,92 138,92 126,118 74,118" fill="#0ea5e9"/><polygon points="94,48 106,48 102,78 98,78" fill="#facc15"/>`
  },
  {
    id: "builtin-anime-neko",
    displayName: "Gato Cósmico",
    category: "anime",
    bgColor: "#4c1d95",
    bg1: "#8b5cf6",
    bg2: "#3b0764",
    accent: "#f472b6",
    body: `<polygon points="56,48 84,80 54,96" fill="#1e1b4b"/><polygon points="144,48 116,80 146,96" fill="#1e1b4b"/><circle cx="100" cy="112" r="46" fill="#1e1b4b"/><circle cx="80" cy="106" r="10" fill="#fde047"/><circle cx="120" cy="106" r="10" fill="#fde047"/><circle cx="80" cy="106" r="4" fill="#111827"/><circle cx="120" cy="106" r="4" fill="#111827"/><path d="M92 124q8 8 16 0" stroke="#f472b6" stroke-width="5" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-anime-shonen",
    displayName: "Chama",
    category: "anime",
    bgColor: "#c2410c",
    bg1: "#ef4444",
    bg2: "#f97316",
    accent: "#fef08a",
    body: `<path d="M100 32c22 26 42 46 42 78a42 42 0 1 1-84 0c0-32 20-52 42-78z" fill="#fef08a"/><path d="M100 66c14 16 24 28 24 46a24 24 0 1 1-48 0c0-18 10-30 24-46z" fill="#f97316"/>${smileyEyes(112, "#111827")}`
  },
  // Gaming
  {
    id: "builtin-gaming-controller",
    displayName: "Player 1",
    category: "gaming",
    bgColor: "#064e3b",
    bg1: "#10b981",
    bg2: "#065f46",
    accent: "#6ee7b7",
    body: `<rect x="38" y="72" width="124" height="62" rx="28" fill="#111827"/><path d="M68 92v22M57 103h22" stroke="#34d399" stroke-width="7" stroke-linecap="round"/><circle cx="124" cy="96" r="6" fill="#f43f5e"/><circle cx="138" cy="108" r="6" fill="#38bdf8"/><circle cx="124" cy="116" r="6" fill="#facc15"/>`
  },
  {
    id: "builtin-gaming-cyber",
    displayName: "Cyber Visor",
    category: "gaming",
    bgColor: "#172554",
    bg1: "#2563eb",
    bg2: "#0f172a",
    accent: "#22d3ee",
    body: `<circle cx="100" cy="106" r="50" fill="#1e293b"/><rect x="52" y="84" width="96" height="28" rx="14" fill="#22d3ee"/><path d="M64 98h72" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/><path d="M84 132h32" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/>`
  },
  {
    id: "builtin-gaming-arcade",
    displayName: "Arcade",
    category: "gaming",
    bgColor: "#4a044e",
    bg1: "#d946ef",
    bg2: "#701a75",
    accent: "#fde047",
    body: `<path d="M54 142V96a46 46 0 0 1 92 0v46l-16-12-15 12-15-12-15 12-15-12z" fill="#38bdf8"/><circle cx="84" cy="96" r="11" fill="#fff"/><circle cx="116" cy="96" r="11" fill="#fff"/><circle cx="88" cy="96" r="5" fill="#0f172a"/><circle cx="120" cy="96" r="5" fill="#0f172a"/>`
  },
  {
    id: "builtin-gaming-alien",
    displayName: "Invasor",
    category: "gaming",
    bgColor: "#14532d",
    bg1: "#22c55e",
    bg2: "#14532d",
    accent: "#bbf7d0",
    body: `<rect x="64" y="66" width="72" height="62" rx="14" fill="#86efac"/><rect x="50" y="90" width="16" height="26" rx="6" fill="#86efac"/><rect x="134" y="90" width="16" height="26" rx="6" fill="#86efac"/><rect x="76" y="84" width="14" height="16" rx="4" fill="#052e16"/><rect x="110" y="84" width="14" height="16" rx="4" fill="#052e16"/><rect x="86" y="112" width="28" height="8" rx="4" fill="#052e16"/>`
  },
  // Animation / Cute Animals
  {
    id: "builtin-animation-fox",
    displayName: "Raposa",
    category: "animation",
    bgColor: "#c2410c",
    bg1: "#fb923c",
    bg2: "#c2410c",
    accent: "#ffedd5",
    body: `<polygon points="52,46 82,80 52,96" fill="#ea580c"/><polygon points="148,46 118,80 148,96" fill="#ea580c"/><circle cx="100" cy="112" r="46" fill="#f97316"/><path d="M58 118c12 24 30 34 42 34s30-10 42-34c-14 6-28 6-42 0-14 6-28 6-42 0z" fill="#fff7ed"/>${smileyEyes(104, "#111827")}<circle cx="100" cy="122" r="7" fill="#111827"/>`
  },
  {
    id: "builtin-animation-panda",
    displayName: "Panda",
    category: "animation",
    bgColor: "#334155",
    bg1: "#64748b",
    bg2: "#1e293b",
    accent: "#f8fafc",
    body: `<circle cx="64" cy="68" r="18" fill="#0f172a"/><circle cx="136" cy="68" r="18" fill="#0f172a"/><circle cx="100" cy="110" r="48" fill="#ffffff"/><ellipse cx="78" cy="104" rx="15" ry="18" fill="#0f172a"/><ellipse cx="122" cy="104" rx="15" ry="18" fill="#0f172a"/><circle cx="80" cy="102" r="5" fill="#fff"/><circle cx="120" cy="102" r="5" fill="#fff"/><ellipse cx="100" cy="124" rx="8" ry="6" fill="#0f172a"/>`
  },
  {
    id: "builtin-animation-owl",
    displayName: "Coruja",
    category: "animation",
    bgColor: "#3f3f46",
    bg1: "#6366f1",
    bg2: "#312e81",
    accent: "#fde047",
    body: `<circle cx="100" cy="110" r="50" fill="#a5b4fc"/><circle cx="78" cy="102" r="20" fill="#fff"/><circle cx="122" cy="102" r="20" fill="#fff"/><circle cx="78" cy="102" r="9" fill="#1e1b4b"/><circle cx="122" cy="102" r="9" fill="#1e1b4b"/><polygon points="100,112 92,128 108,128" fill="#f59e0b"/>`
  },
  {
    id: "builtin-animation-penguin",
    displayName: "Pinguim",
    category: "animation",
    bgColor: "#0369a1",
    bg1: "#38bdf8",
    bg2: "#0369a1",
    accent: "#e0f2fe",
    body: `<circle cx="100" cy="110" r="50" fill="#0f172a"/><path d="M62 114a38 38 0 0 0 76 0c0-18-10-30-22-30-8 0-12 6-16 12-4-6-8-12-16-12-12 0-22 12-22 30z" fill="#f8fafc"/>${smileyEyes(100, "#0f172a")}<polygon points="100,110 88,122 112,122" fill="#f97316"/>`
  },
  {
    id: "builtin-animation-smile-red",
    displayName: "Clássico Rubro",
    category: "animation",
    bgColor: "#dc2626",
    bg1: "#ef4444",
    bg2: "#991b1b",
    accent: "#fecaca",
    body: `${smileyEyes(86, "#ffffff")}<path d="M66 124q34 26 68 0" stroke="#ffffff" stroke-width="10" stroke-linecap="round" fill="none"/>`
  },
  {
    id: "builtin-animation-smile-blue",
    displayName: "Clássico Azul",
    category: "animation",
    bgColor: "#2563eb",
    bg1: "#3b82f6",
    bg2: "#1d4ed8",
    accent: "#bfdbfe",
    body: `${smileyEyes(86, "#ffffff")}<path d="M66 124q34 26 68 0" stroke="#ffffff" stroke-width="10" stroke-linecap="round" fill="none"/>`
  }
];

export const BUILTIN_AVATARS = Object.freeze(
  AVATAR_SPECS.map((spec, index) =>
    Object.freeze({
      id: spec.id,
      displayName: spec.displayName,
      imageUrl: makeAvatarSvg(spec),
      category: spec.category,
      sortOrder: 1000 + index,
      bgColor: spec.bgColor,
      builtin: true
    })
  )
);

export function mergeAvatarCatalogs(remoteAvatars = []) {
  const seen = new Set();
  const merged = [];
  for (const entry of [
    ...(Array.isArray(remoteAvatars) ? remoteAvatars : []),
    ...BUILTIN_AVATARS
  ]) {
    if (!entry?.id || !entry?.imageUrl || seen.has(entry.id)) continue;
    seen.add(entry.id);
    merged.push(entry);
  }
  return merged;
}

export function getBuiltinAvatarImageUrl(avatarId = "") {
  const id = String(avatarId || "").trim();
  if (!id) return null;
  return BUILTIN_AVATARS.find((entry) => entry.id === id)?.imageUrl || null;
}
