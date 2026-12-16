// Author: yunnuo <ymz@ebox.vip>
// Description: Theme-aware illustrations of the shared application core and account flows.
import { Check, KeyRound, Mail, ShieldCheck, UserRound, UserRoundPlus } from 'lucide-react';

const symbols = { account: UserRound, register: UserRoundPlus, mail: Mail, recover: KeyRound, secure: ShieldCheck, done: Check };
export type AccountScene = keyof typeof symbols;

/** The two contour fans scale with the page, including long registration forms. */
export function AccountBackdrop() {
  return <div aria-hidden="true" className="account-backdrop pointer-events-none absolute inset-0 -z-10 overflow-hidden">
    <svg viewBox="0 0 1440 960" preserveAspectRatio="none" className="size-full" fill="none">
      {Array.from({ length: 29 }, (_, i) => <g key={i} strokeWidth="1">
        <path className="stroke-accent" strokeOpacity=".18" vectorEffect="non-scaling-stroke"
          d={`M-40 ${425 + i * 17} C225 ${910 + i * 3} 382 ${692 + i * 12} ${770 + i * 15} 1010`} />
        <path className="stroke-chart-4" strokeOpacity=".23" vectorEffect="non-scaling-stroke"
          d={`M${300 + i * 23} -40 C870 ${310 - i * 9} 1230 ${-135 + i * 10} 1480 ${375 + i * 12}`} />
      </g>)}
    </svg>
  </div>;
}

// All faces share one projection so the stack, windows and connector paths line up.
function Platform({ x, y, width, active = false }: { x: number; y: number; width: number; active?: boolean }) {
  return <g transform={`translate(${x} ${y}) scale(${width / 200})`} strokeLinejoin="round">
    <path d="M-100 0v12q0 5 8 9l80 39q12 6 24 0l80-39q8-4 8-9V0" className="fill-primary-soft" />
    <path d="M0 52v11l92-42q8-4 8-9V0Z" stroke="none" fill="currentColor" fillOpacity=".14" />
    <path d="m-92-8 80-39q12-6 24 0L92-8q16 8 0 16L12 47q-12 6-24 0L-92 8q-16-8 0-16Z" className="fill-surface" />
    <path d="m-85 18 13 6.5m5 2.5 5 2.5" strokeLinecap="round" strokeWidth="2.5" />
    <g stroke="none" fill="currentColor">
      <circle cx="85" cy="18" r="3" /><circle cx="75" cy="23" r="3" opacity=".5" />
    </g>
    {active && <>
      <path d="M-57 0 0-28 57 0 0 28Z" className="fill-primary-soft" />
      <path d="M-34 0 0-17 34 0 0 17Z" fill="currentColor" />
      <path d="M-13 0 0-6.5 13 0 0 6.5Z" className="fill-surface" stroke="none" />
    </>}
  </g>;
}

function Traces() {
  return <g strokeWidth="1.25">
    <path d="m-20 168 460 230M-20 228l360 180M-20 288l240 120M540 168 80 398m460-170L180 408m360-120L300 408" strokeDasharray="4 6" strokeOpacity=".19" />
    <path d="m10 275 80-40 48 24 58-29m116 10 55-28 55 27 78-39M33 332l82-41 52 26 66-33m56 8 94 47 66-33 73 36" strokeOpacity=".55" />
    {[[10, 275], [90, 235], [138, 259], [367, 212], [422, 239], [500, 200], [33, 332], [115, 291], [167, 317], [383, 339], [449, 306]].map(([x, y]) =>
      <circle key={x} cx={x} cy={y} r={3.5} className="fill-surface" />)}
  </g>;
}

export function AccountArtwork({ scene }: { scene: AccountScene }) {
  const Symbol = symbols[scene];
  return <svg aria-hidden="true" viewBox="40 26 440 348" className="w-full text-accent" stroke="currentColor" fill="none" strokeWidth="2" strokeLinejoin="round">
    <Traces />
    <Platform x={260} y={258} width={236} />
    <Platform x={260} y={229} width={236} />
    <path d="M164 164v63m192-96v91M260 43v38" strokeDasharray="5 7" opacity=".4" />
    <g transform="translate(169 114) skewY(-15)">
      <rect x="9" y="8" width="174" height="138" rx="18" className="fill-primary-soft" />
      <rect width="174" height="138" rx="18" className="fill-surface" />
      <path d="M0 32h174" strokeOpacity=".45" />
      {[18, 30, 42].map(x => <circle key={x} cx={x} cy="17" r="2.8" fill="currentColor" stroke="none" />)}
      <circle cx="87" cy="84" r="38" className="fill-primary-soft" stroke="none" />
      <Symbol x="65" y="62" width="44" height="44" strokeWidth={1.6} />
    </g>
    <g transform="translate(316 174) skewY(16)">
      <rect width="73" height="50" rx="10" fill="currentColor" />
      {[20, 36, 52].map(x => <circle key={x} cx={x} cy="25" r="4" className="fill-on-primary" stroke="none" />)}
    </g>
  </svg>;
}

export function CoreArtwork() {
  return <svg aria-hidden="true" viewBox="0 0 520 390" className="w-full text-accent" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <Traces />
    <path d="M122 86 255 20l136 68m-132 2v92M54 185l100 50m304-89-120 61" strokeDasharray="4 6" strokeOpacity=".45" />
    <g transform="translate(40 55) skewY(18)">
      <rect x="-5" y="5" width="164" height="111" rx="9" className="fill-primary-soft" />
      <rect width="164" height="111" rx="9" className="fill-surface" />
      <path d="M0 22h164M50 22v89" strokeOpacity=".4" />
      {[12, 21, 30].map(x => <circle key={x} cx={x} cy="11" r="2.2" fill="currentColor" stroke="none" />)}
      <g stroke="none" fill="currentColor">
        <rect x="9" y="34" width="32" height="9" rx="3" opacity=".8"/>
        <rect x="9" y="51" width="23" height="5" rx="2" opacity=".3"/>
        <rect x="9" y="65" width="27" height="5" rx="2" opacity=".3"/>
        <rect x="61" y="34" width="92" height="30" rx="4" opacity=".14"/>
        <rect x="61" y="75" width="41" height="23" rx="4" opacity=".28"/>
        <rect x="112" y="75" width="41" height="23" rx="4" opacity=".14"/>
      </g>
    </g>
    <g transform="translate(319 92) skewY(-20)">
      <rect x="6" y="4" width="151" height="98" rx="9" className="fill-primary-soft" />
      <rect width="151" height="98" rx="9" className="fill-surface" />
      <rect x="7" y="7" width="137" height="84" rx="5" fill="currentColor" />
      <path d="m26 32 13 10-13 10m22 0h20" className="stroke-on-primary" strokeWidth="4" strokeLinecap="round" />
      <path d="m23 69h64m8 0h24" className="stroke-on-primary" strokeOpacity=".5" strokeWidth="4" strokeLinecap="round" />
    </g>
    <Platform x={240} y={265} width={225} />
    <Platform x={240} y={230} width={225} />
    <Platform x={240} y={195} width={225} active />
    <g transform="translate(377 249) skewY(-24)">
      <rect x="5" y="3" width="112" height="74" rx="6" className="fill-primary-soft" />
      <rect width="112" height="74" rx="6" className="fill-surface" />
      <rect x="7" y="7" width="98" height="60" rx="3" className="fill-primary-soft" stroke="none" />
      <path d="M0 74h112L81 94H-32Z" className="fill-surface" />
      <path d="M-32 94v4H81l31-20v-4L81 94Z" className="fill-primary-soft" />
      <path d="m-7 87 11-8h82l-11 8Z" fill="currentColor" opacity=".35" />
      <path d="m42 37 14-8 14 8-14 8Z" fill="currentColor" />
    </g>
  </svg>;
}
