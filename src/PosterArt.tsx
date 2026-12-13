export function PostalMark() {
  return (
    <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
      <path d="M17 0h6v10h6v7h11v6H29v7h-6v10h-6V30h-6v-7H0v-6h11v-7h6z" />
      <path d="M5 5h6v6H5zm24 0h6v6h-6zM5 29h6v6H5zm24 0h6v6h-6z" />
    </svg>
  )
}

/** Почтовый штемпель для финальной сцены: кольца, круговая строка и крест. */
export function CelebrationPrint() {
  return (
    <svg viewBox="0 0 200 200" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="100" cy="100" r="97" strokeWidth="2.5" />
      <circle cx="100" cy="100" r="89" strokeWidth="1" strokeDasharray="2 6" />
      <circle cx="100" cy="100" r="55" strokeWidth="2.5" />
      <defs>
        <path id="celebration-ring-text" d="M100 100 m-72 0 a72 72 0 1 1 144 0 a72 72 0 1 1 -144 0" />
      </defs>
      <text className="print-ring-text" fill="currentColor" stroke="none">
        <textPath href="#celebration-ring-text">SECRET SANTA · МИССИЯ ВЫПОЛНЕНА · ЗИМА 2026 · SECRET SANTA · МИССИЯ ВЫПОЛНЕНА ·</textPath>
      </text>
      <g transform="translate(80 80)" fill="currentColor" stroke="none">
        <path d="M17 0h6v10h6v7h11v6H29v7h-6v10h-6V30h-6v-7H0v-6h11v-7h6z" />
        <path d="M5 5h6v6H5zm24 0h6v6h-6zM5 29h6v6H5zm24 0h6v6h-6z" />
      </g>
    </svg>
  )
}

export function Ornaments() {
  return (
    <div className="ornaments" aria-hidden="true">
      <div className="present">
        <div className="parcel">
          <div className="parcel-front" />
          <div className="parcel-side" />
          <div className="parcel-top" />
        </div>
        <svg className="parcel-bow" viewBox="25 0 85 50" fill="none">
          <defs>
            <linearGradient id="ribbon" x1="38" y1="5" x2="92" y2="45" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fff7a4" /><stop offset=".27" stopColor="#f8ffe1" /><stop offset=".55" stopColor="#d7f284" /><stop offset="1" stopColor="#819b3f" />
            </linearGradient>
          </defs>
          <path d="M65 45C42 37 22 17 34 9c16-11 32 19 34 34 4-18 17-38 29-34 20 8-7 32-27 36Z" stroke="#6b8331" strokeWidth="9" />
          <path d="M65 43C42 35 23 15 34 8c16-11 33 19 34 33 4-17 17-38 29-33 20 8-7 31-27 35Z" stroke="url(#ribbon)" strokeWidth="7" />
          <ellipse cx="68" cy="43" rx="9" ry="5" fill="#f3ffb2" />
        </svg>
      </div>
      <svg className="bauble" viewBox="0 0 130 147" fill="none">
        <defs>
          <radialGradient id="bauble-glass" cx=".28" cy=".2" r=".82">
            <stop stopColor="#fff7d8" /><stop offset=".15" stopColor="#ffd3e4" /><stop offset=".37" stopColor="#ea717e" />
            <stop offset=".63" stopColor="#a32156" /><stop offset=".82" stopColor="#673477" /><stop offset="1" stopColor="#48274c" />
          </radialGradient>
          <linearGradient id="bauble-foil" x1="24" y1="104" x2="101" y2="53" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8762a0" /><stop offset=".22" stopColor="#f4b0d1" /><stop offset=".46" stopColor="#fff3ba" />
            <stop offset=".68" stopColor="#adf6e1" /><stop offset=".85" stopColor="#b6a2ff" /><stop offset="1" stopColor="#ffa8ba" />
          </linearGradient>
        </defs>
        <circle cx="65" cy="15" r="11" stroke="#fff0b1" strokeWidth="3" />
        <circle cx="65" cy="87" r="53" fill="url(#bauble-glass)" />
        <path d="M17 67q45 28 96-3M13 83q51 31 104-3M15 99q50 29 101-3M25 117q40 23 80-4" stroke="url(#bauble-foil)" strokeWidth="3" opacity=".8" />
        <path d="M50 24h30l-3 15H53Z" fill="url(#bauble-foil)" />
        <path d="M55 25v10m9-10v12m9-12v11" stroke="#805a44" strokeOpacity=".65" />
        <ellipse cx="39" cy="56" rx="12" ry="4" fill="#fffae9" opacity=".54" transform="rotate(-37 39 56)" />
      </svg>
      <svg className="poster-stars" viewBox="0 0 1000 470" preserveAspectRatio="none">
        <g fill="#eaf7ab">
          <path d="m134 111 5 15 15 5-15 5-5 15-5-15-15-5 15-5z" />
          <path d="m851 72 3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
          <path d="m886 225 6 14 15 3-12 9 1 16-12-9-15 6 4-15-11-11 16-1z" />
        </g>
        <g fill="#fff7d9">
          <path d="m97 235 2 7 7 2-7 2-2 7-2-7-7-2 7-2z" />
          <path d="m270 308 4 11 11 4-11 4-4 11-4-11-11-4 11-4z" />
          <path d="m739 357 4 13 13 4-13 4-4 13-4-13-13-4 13-4z" />
          <path d="m809 157 2 7 7 2-7 2-2 7-2-7-7-2 7-2z" />
        </g>
      </svg>
    </div>
  )
}
