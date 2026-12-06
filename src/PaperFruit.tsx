/*
BRIEF   Qinghe retail fruit counter, 3 fruits / 6 batches, warm quiet morning.
SUBJECT Folded blueberry clusters, paired cherries and tomato; one fold = one saleable day.
STOCK   240gsm matte cardstock, 1.4px brown cut edge, 0.055 fibre opacity.
PALETTE ground #f5f0e5, cream #fffaf0, kraft #e4d7ba, moss #4d6348,
        berry #536482 / #8796b4, ruby #a94542 / #cf7060, ink #343e32,
        shadow #a27642, leaf #849467, lip #d8dfcb.
LIGHT   warm key upper-left azimuth 55deg elevation 48deg; fill 0.3; amber shadows.
LENS    orthographic SVG macro equivalent 30deg FOV / 48deg pitch, sharp fruit,
        soft background ground marks only; readable DOM text receives zero blur.
FORMAT  responsive desktop workbench 1440x900; 960x631 and 390px narrow checks.
GROUND  printed cream produce-counter sheet, 3 folded kraft display trays.
LAYOUT  3 fruit groups, 7 berry pieces / 2 cherries / 2 tomatoes, 6 batch calendars.
MOTION  crease rotation 0.85s, 0.08s stagger, 10% overshoot; idle 0; no camera motion.
LIFE    interaction-led leaf turn, batch selection and fold response; no ambient clutter.
TYPES   faceted folded volumes, V-fold leaves, layered die-cut sepals, accordion calendars.
SOUND   none.
BANNED  gloss, inflated fruit, black shadows, sticker halos, scaling/fading paper,
        blur on data, fake realtime dates, visual day counts without numeric labels.
QA      blueberry material crop, 3 fruit silhouettes, 6 calendars, inclusive final day,
        expired=0 folds, 960px no overflow, keyboard focus, reduced motion.
*/
import { useId } from 'react';

function Berry({ x, y, r, turn = 0 }: { x: number; y: number; r: number; turn?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 40})`}>
    <path d="M-32-21 -9-38 20-34 37-10 32 21 9 38 -22 31 -39 7Z" fill="#566684" stroke="#424d63" strokeWidth="1.5"/>
    <path d="M-32-21 -9-38 20-34 1-8Z" fill="#a2afc7"/>
    <path d="M20-34 37-10 1-8Z" fill="#7f91b1"/>
    <path d="M1-8 37-10 32 21 9 38Z" fill="#4d5f7f"/>
    <path d="M1-8 9 38 -22 31 -39 7Z" fill="#6d7e9e"/>
    <path d="M-39 7 -32-21 1-8Z" fill="#8798b8"/>
    <path d="M-31-20 -9-36 19-32" fill="none" stroke="#d0d8e1" strokeWidth="1.5"/>
    <path d="M-10-12 -4-23 3-17 12-20 12-10 21-6 11 0 10 9 0 5 -8 10 -10 0 -20-5Z" fill="#36445d" stroke="#4a5870" strokeWidth="1"/>
    <path d="M-5-17 1-10 9-16 7-6 14-3 5 0 4 5 -1 1 -6 5 -5-2 -13-5 -5-7Z" fill="#a8b4ce"/>
  </g>;
}

export default function PaperFruit({ productId }: { productId: string }) {
  const id = useId().replace(/:/g, '');
  return <svg className={`paper-fruit paper-${productId}`} viewBox="0 0 320 215" aria-hidden="true" focusable="false">
    <defs>
      <filter id={`${id}-cast`} x="-40%" y="-50%" width="180%" height="220%">
        <feDropShadow dx="7" dy="10" stdDeviation="5" floodColor="#a27642" floodOpacity=".24"/>
        <feDropShadow dx="1" dy="2" stdDeviation=".7" floodColor="#795b38" floodOpacity=".24"/>
      </filter>
      <filter id={`${id}-fibre`}>
        <feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="3" seed="12" result="grain"/>
        <feColorMatrix in="grain" type="saturate" values="0"/>
        <feBlend in="SourceGraphic" mode="soft-light"/>
      </filter>
    </defs>
    <path d="M33 168 151 139 287 165 175 204Z" fill="#a88a59" opacity=".12"/>
    <g className="paper-tray" stroke="#ae9870" strokeWidth="1.1">
      <path d="M36 161 147 137 284 158 174 192Z" fill="#e9ddc3"/>
      <path d="M36 161 174 192 174 199 39 168Z" fill="#c4ad83"/>
      <path d="M174 192 284 158 282 165 174 199Z" fill="#d8c6a4"/>
      <path d="M41 161 172 190 278 158" fill="none" stroke="#faf2dd" strokeWidth="2"/>
    </g>
    <g className="paper-sculpture" filter={`url(#${id}-cast)`}>
      {productId === 'blueberry' ? <>
        <path d="M186 81Q191 47 228 41L210 69Z" fill="#849467" stroke="#596b45" strokeWidth="1.3"/>
        <path d="M188 80 228 41 208 53Z" fill="#b2bd91"/>
        <path d="M163 72 138 39 179 50 190 79Z" fill="#718354" stroke="#596b45" strokeWidth="1.3"/>
        <path d="M140 41 181 66 179 50Z" fill="#a9b582"/>
        <Berry x={139} y={91} r={39} turn={-12}/>
        <Berry x={197} y={95} r={35} turn={20}/>
        <Berry x={235} y={129} r={32} turn={-18}/>
        <Berry x={94} y={129} r={32} turn={12}/>
        <Berry x={140} y={143} r={40} turn={7}/>
        <Berry x={192} y={153} r={34} turn={-14}/>
        <Berry x={167} y={111} r={35} turn={-8}/>
      </> : productId === 'cherry' ? <>
        <path d="M118 107 125 68 167 26 176 29 139 72 129 115Z" fill="#596b44" stroke="#49553b" strokeWidth="1.3"/>
        <path d="M174 28 201 59 211 103 201 112 192 65 167 31Z" fill="#74865a" stroke="#49553b" strokeWidth="1.3"/>
        <path d="M164 34 186 17 232 25 201 47Z" fill="#8c9d6b" stroke="#52623f" strokeWidth="1.4"/>
        <path d="M165 34 232 25 196 33Z" fill="#bdc89b"/>
        <g>
          <path d="M88 102 118 91 143 99 160 123 155 154 133 177 101 173 80 151 77 125Z" fill="#b5524b" stroke="#713c38" strokeWidth="1.5"/>
          <path d="M88 102 118 91 121 127 77 125Z" fill="#dc8e79"/>
          <path d="M118 91 143 99 160 123 121 127Z" fill="#c86d60"/>
          <path d="M121 127 160 123 155 154 133 177Z" fill="#913b3b"/>
          <path d="M121 127 133 177 101 173 80 151Z" fill="#b64f49"/>
          <path d="M89 103 118 93 141 100" fill="none" stroke="#f0ba9e" strokeWidth="1.6"/>
          <path d="M106 101 126 103 132 111 117 115Z" fill="#804239"/>
        </g>
        <g>
          <path d="M180 108 207 99 231 113 243 140 233 169 209 187 180 178 164 154 163 129Z" fill="#a74844" stroke="#713c38" strokeWidth="1.5"/>
          <path d="M180 108 207 99 202 140 163 129Z" fill="#d88370"/>
          <path d="M207 99 231 113 243 140 202 140Z" fill="#c56354"/>
          <path d="M202 140 243 140 233 169 209 187Z" fill="#84363a"/>
          <path d="M163 129 202 140 209 187 180 178 164 154Z" fill="#af4c47"/>
          <path d="M181 109 207 101 230 114" fill="none" stroke="#edb599" strokeWidth="1.5"/>
          <path d="M191 109 209 109 215 117 201 120Z" fill="#713b35"/>
        </g>
      </> : <>
        <g transform="translate(45 1)">
          <path d="M109 112 132 94 158 99 178 122 173 151 152 171 124 167 103 146Z" fill="#c9755b" stroke="#904c3b" strokeWidth="1.3"/>
          <path d="M109 112 132 94 139 127 103 146Z" fill="#e5a179"/>
          <path d="M132 94 158 99 178 122 139 127Z" fill="#d58a64"/>
          <path d="M139 127 178 122 173 151 152 171Z" fill="#af5e48"/>
          <path d="M139 127 152 171 124 167 103 146Z" fill="#c46c50"/>
          <path d="M122 102 140 107 160 94 153 113 171 125 146 122 134 138 132 117 112 120Z" fill="#7c8852" stroke="#59643b" strokeWidth="1.2"/>
        </g>
        <path d="M83 108 107 86 144 80 178 99 190 132 178 163 149 182 112 178 86 157 76 129Z" fill="#c85f4b" stroke="#934837" strokeWidth="1.5"/>
        <path d="M83 108 107 86 144 80 135 125 76 129Z" fill="#e69b7b"/>
        <path d="M144 80 178 99 190 132 135 125Z" fill="#d97d61"/>
        <path d="M135 125 190 132 178 163 149 182Z" fill="#aa4c3c"/>
        <path d="M135 125 149 182 112 178 86 157 76 129Z" fill="#c5614c"/>
        <path d="M84 108 108 88 143 82 176 100" fill="none" stroke="#f6c5a4" strokeWidth="1.6"/>
        <path className="paper-leaf" d="M122 87 125 66 139 88 169 74 158 100 184 109 150 115 144 142 128 118 101 133 110 107 89 99Z" fill="#7b8d55" stroke="#53663d" strokeWidth="1.5"/>
        <path d="M125 68 139 103 169 76 147 103 180 109 142 111 144 139 134 108 103 129 120 104 92 100 127 101Z" fill="#aebc86"/>
        <path d="M134 98 137 63 145 61 144 102Z" fill="#55693f" stroke="#495735" strokeWidth="1.2"/>
      </>}
    </g>
    <g opacity=".055" filter={`url(#${id}-fibre)`} pointerEvents="none"><path d="M40 160 147 138 281 158 174 191Z" fill="#e6d8ba"/></g>
  </svg>;
}
