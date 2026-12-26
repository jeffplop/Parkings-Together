/** Isotipo: una P con un auto adentro. */
export default function Logo({ lado = 32 }) {
  return (
    <svg viewBox="22 8 70 89" width={lado * 0.79} height={lado} aria-hidden="true">
      <defs>
        <linearGradient id="logo-color" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#2dd4bf" />
        </linearGradient>
        <mask id="logo-auto">
          <rect width="100" height="100" fill="#fff" />
          <path d="M45,40 65,40 70,50 75,50c2.76,0 5,2.24 5,5v10H70a5,5 0 0 1-10,0H50a5,5 0 0 1-10,0H35V55c0-2.76 2.24-5 5-5Zm0,3-3,7h10v-7Zm20,0H55v7h13Z" fill="#000" />
        </mask>
      </defs>
      <path
        d="M25,10H55a35,35 0 0 1 0,70H45V95H25ZM45,30V60H55a15,15 0 0 0 0-30Z"
        fill="url(#logo-color)"
        fillRule="evenodd"
        mask="url(#logo-auto)"
      />
    </svg>
  );
}
