/*
BRIEF   Qinghe retail fruit counter; today three live fruits, a paper archive for the full catalogue.
SUBJECT Folded blueberries, cherries and tomato; one fold = one saleable day, one paper sheet = 5 units of stock.
STOCK   240gsm matte cardstock, 1.4px brown cut edge, 0.055 fibre opacity.
PALETTE ground #f5f0e5, cream #fffaf0, kraft #e4d7ba, moss #4d6348,
        berry #536482 / #8796b4, ruby #a94542 / #cf7060, ink #343e32,
        shadow #a27642, leaf #849467, lip #d8dfcb.
LIGHT   warm key upper-left azimuth 55deg elevation 48deg; fill 0.3; amber shadows.
LENS    orthographic SVG macro equivalent 30deg FOV / 48deg pitch, sharp fruit,
        soft background ground marks only; readable DOM text receives zero blur.
FORMAT  responsive desktop workbench 1440x900; 960x631 and 390px narrow checks.
GROUND  printed cream produce-counter sheet, folded kraft display trays, paper stock tabs.
LAYOUT  3 live fruit groups, 12 archived fruit pieces, 6 batch calendars and stock strips.
MOTION  crease rotation 0.85s, 0.08s stagger, 10% overshoot; stock folds settle on selection.
LIFE    interaction-led leaf turn, batch selection and fold response; no ambient clutter.
TYPES   faceted folded volumes, V-fold leaves, layered die-cut sepals, accordion calendars,
        die-cut stock tabs.
SOUND   none.
BANNED  gloss, inflated fruit, black shadows, sticker halos, scaling/fading paper,
        blur on data, fake realtime dates, visual counts without numeric labels.
QA      blueberry material crop, 15 fruit silhouettes, 6 calendars, inclusive final day,
        expired=0 folds, stock tabs match quantity, 960px no overflow, keyboard focus,
        reduced motion.
*/
import { useId } from 'react';
import { fruitVisual, type FruitPalette } from './lib/fruitCatalog';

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

function Grape({ x, y, r, turn = 0, p }: { x: number; y: number; r: number; turn?: number; p: FruitPalette }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 34})`}>
    <path d="M-30-20 -10-34 17-30 31-10 28 17 8 32 -19 28 -33 6Z" fill={p.base} stroke={p.edge} strokeWidth="1.2"/>
    <path d="M-30-20 -10-34 17-30 0-7Z" fill={p.light}/>
    <path d="M17-30 31-10 28 17 0-7Z" fill={p.dark}/>
    <path d="M28 17 8 32 -19 28 0-7Z" fill={p.mid}/>
    <path d="M-28-18 -10-31 15-27" fill="none" stroke="#e3d7e8" strokeWidth="1.2"/>
    <path d="M-6-13 0-18 6-12 0-6Z" fill={p.light} opacity=".55"/>
  </g>;
}

function Mango({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M98 134C90 105 116 68 156 59C194 50 232 76 238 111C244 147 218 171 180 175C142 179 110 167 98 134Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M98 134C90 105 116 68 156 59C167 56 178 56 188 58C155 75 136 113 139 159C121 157 106 149 98 134Z" fill={p.light}/>
    <path d="M188 58C208 68 232 86 238 111C244 147 218 171 180 175C202 151 209 109 188 58Z" fill={p.dark}/>
    <path d="M156 59C179 76 187 110 178 155C150 159 133 147 129 121C141 98 153 80 156 59Z" fill={p.mid}/>
    <path d="M105 126C103 107 118 81 143 68" fill="none" stroke={p.light} strokeWidth="1.8" strokeLinecap="round"/>
    <path d="M214 51C224 34 244 29 258 35C255 52 242 63 225 62Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M215 50C227 46 238 41 249 34" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <path d="M215 51 208 66 218 62Z" fill={p.dark} stroke={p.edge} strokeWidth=".8"/>
  </g>;
}

function Banana({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M142 80 151 58 205 65 197 84Z" fill="#a88347" stroke="#72562c" strokeWidth="1.2"/>
    <path d="M112 87C96 119 101 152 121 166C132 174 146 171 153 162C130 153 120 128 132 99Z" fill={p.base} stroke={p.edge} strokeWidth="1.4"/>
    <path d="M116 94C106 120 108 145 123 158" fill="none" stroke={p.light} strokeWidth="2" strokeLinecap="round"/>
    <path d="M144 82C128 114 133 147 153 161C164 169 178 166 185 157C162 148 152 123 164 94Z" fill={p.mid} stroke={p.edge} strokeWidth="1.4"/>
    <path d="M148 89C138 115 140 140 155 153" fill="none" stroke={p.light} strokeWidth="1.8"/>
    <path d="M176 84C160 116 165 149 185 163C196 171 210 168 217 159C194 150 184 125 196 96Z" fill={p.base} stroke={p.edge} strokeWidth="1.4"/>
    <path d="M180 91C170 117 172 142 187 155" fill="none" stroke={p.light} strokeWidth="1.8"/>
    <path d="M120 163 129 170 136 164Z" fill="#6c5227"/>
    <path d="M152 158 161 165 168 158Z" fill="#6c5227"/>
    <path d="M184 160 193 167 200 160Z" fill="#6c5227"/>
  </g>;
}

function Apple({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M100 117C100 88 124 67 158 67 193 67 219 89 219 119c0 34-26 56-61 56-36 0-58-24-58-58Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M100 117C100 88 124 67 158 67c10 0 19 2 27 5-30 19-44 55-37 102-28-5-48-27-48-57Z" fill={p.light}/>
    <path d="M185 72c21 12 34 30 34 47 0 34-26 56-61 56 24-23 31-65 27-103Z" fill={p.dark}/>
    <path d="M158 67c18 19 22 55 13 108-30 0-51-14-53-41 9-27 27-50 40-67Z" fill={p.mid}/>
    <path d="M143 68c3 10 8 14 15 14s13-4 16-13c-4-4-9-6-15-6s-12 1-16 5Z" fill={p.dark}/>
    <path d="M158 67 160 46 167 46 164 68Z" fill="#6b4a2e" stroke="#4f351f" strokeWidth="1"/>
    <path d="M166 49C178 35 195 32 207 39 203 53 190 61 174 59Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M167 49C179 45 190 41 201 36" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <path d="M116 102C120 84 134 74 150 70" fill="none" stroke={p.light} strokeWidth="1.8" strokeLinecap="round"/>
  </g>;
}

function Orange({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M104 120c0-30 24-53 55-53 32 0 57 23 57 53 0 31-25 54-57 54-31 0-55-23-55-54Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M104 120c0-30 24-53 55-53 8 0 16 2 23 5-24 17-37 48-34 91-25-7-44-24-44-43Z" fill={p.light}/>
    <path d="M182 72c21 13 34 29 34 48 0 31-25 54-57 54 21-23 30-63 23-102Z" fill={p.dark}/>
    <path d="M159 67c18 18 24 49 20 87-26 0-45-13-49-35 6-24 17-43 29-52Z" fill={p.mid}/>
    <path d="M121 82c14 21 20 45 18 76" fill="none" stroke={p.light} strokeWidth="1.5" opacity=".8"/>
    <path d="M197 82c-14 21-20 45-18 76" fill="none" stroke={p.dark} strokeWidth="1.3" opacity=".7"/>
    <path d="M152 69c3-9 10-15 19-16" fill="none" stroke={p.dark} strokeWidth="2" strokeLinecap="round"/>
    <path d="M171 61C180 47 197 42 211 48 207 62 194 70 178 68Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M172 61C183 58 194 54 204 49" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <path d="M158 67l4 4 4-4" fill="none" stroke={p.edge} strokeWidth="1.2"/>
  </g>;
}

function Pear({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M158 62c18 0 32 14 32 30 0 11-7 19-9 29-3 22-11 38-23 45-12-7-20-23-23-45-2-10-9-18-9-29 0-16 14-30 32-30Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M158 62c-13 0-24 7-29 18-4 9-1 17 2 25 4 12 6 32 14 53-11-9-17-25-19-42-2-10-9-18-9-29 0-16 14-30 32-30Z" fill={p.light} opacity=".9"/>
    <path d="M176 67c9 7 14 16 14 25 0 11-7 19-9 29-3 22-11 38-23 45 10-19 13-46 13-79 0-8 1-14 5-20Z" fill={p.dark}/>
    <path d="M158 62c9 15 14 35 14 55 0 20-5 36-14 49-9-13-14-29-14-49 0-20 5-40 14-55Z" fill={p.mid}/>
    <path d="M158 63 160 42 167 42 164 63Z" fill="#6b4a2e" stroke="#4f351f" strokeWidth="1"/>
    <path d="M166 46C178 32 195 29 207 36 203 50 190 58 174 56Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M167 46C179 42 190 38 201 33" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <path d="M139 104c2 17 6 32 12 43" fill="none" stroke={p.light} strokeWidth="1.6" opacity=".8"/>
  </g>;
}

function Kiwi({ p }: { p: FruitPalette }) {
  const seeds = [[173,104],[188,96],[204,100],[217,114],[214,132],[201,144],[184,147],[170,135]];
  return <g>
    <path d="M92 136c-13-22-8-50 9-66 17-16 42-17 56-2 14 15 13 38 3 57-11 20-31 29-48 24-9-3-15-7-20-13Z" fill={p.base} stroke={p.edge} strokeWidth="1.4"/>
    <path d="M92 136c-13-22-8-50 9-66 9-9 22-13 34-10-20 15-29 42-22 72-8-1-15-3-21-8Z" fill={p.mid}/>
    <path d="M123 75c11 18 10 43-3 63" fill="none" stroke={p.light} strokeWidth="1.4" opacity=".8"/>
    <path d="M196 72c26 0 47 21 47 47s-21 47-47 47-47-21-47-47 21-47 47-47Z" fill={p.base} stroke={p.edge} strokeWidth="1.4"/>
    <path d="M196 82c21 0 38 17 38 38s-17 38-38 38-38-17-38-38 17-38 38-38Z" fill="#a9bd69" stroke="#748843" strokeWidth="1"/>
    <path d="M196 88c17 0 31 14 31 31s-14 31-31 31-31-14-31-31 14-31 31-31Z" fill="#b9cc7b"/>
    <path d="M196 103c9 0 17 8 17 17s-8 17-17 17-17-8-17-17 8-17 17-17Z" fill="#e7e3b4" stroke="#c9c58b" strokeWidth="1"/>
    {seeds.map(([x,y], index) => <ellipse key={index} cx={x} cy={y} rx="2.2" ry="3.2" fill="#423a2c" transform={`rotate(${index * 45} ${x} ${y})`}/>)}
    <path d="M196 87v16M196 137v15M157 121h16M219 121h18" stroke="#8fa55a" strokeWidth="1" opacity=".55"/>
    <path d="M166 82c8-7 18-11 29-11" fill="none" stroke="#e7e6c4" strokeWidth="1.3" opacity=".8"/>
  </g>;
}

function Strawberry({ p }: { p: FruitPalette }) {
  const seeds = [[136,100],[155,96],[175,101],[192,112],[127,118],[148,120],[169,122],[188,132],[143,139],[164,140],[181,146],[154,157]];
  return <g>
    <path d="M160 70c19 0 38 8 40 25 2 18-13 40-40 57-27-17-42-39-40-57 2-17 21-25 40-25Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M160 70c-13 0-25 4-32 12-7 9-4 22 2 33 7 13 17 24 30 37-30-15-45-38-42-57 2-17 21-25 42-25Z" fill={p.light}/>
    <path d="M160 70c15 0 31 5 38 17 7 12 2 28-8 41-8 10-19 18-30 24 15-18 21-38 18-58-1-10-8-18-18-24Z" fill={p.dark}/>
    <path d="M160 70c11 8 17 19 17 31 0 16-7 32-17 51-10-19-17-35-17-51 0-12 6-23 17-31Z" fill={p.mid}/>
    {seeds.map(([x,y], index) => <g key={index}><ellipse cx={x} cy={y} rx="2" ry="3" fill="#f2dfb0" stroke="#b98c61" strokeWidth=".7"/><path d={`M${x} ${y-1.5} ${x-1} ${y+1.5}`} stroke="#c9a46e" strokeWidth=".6"/></g>)}
    <path d="M160 73 150 53 158 62 160 43 164 62 177 51 170 72 189 62 178 79 160 75 142 80 149 65Z" fill={p.leaf} stroke="#52663d" strokeWidth="1.3"/>
    <path d="M160 54 160 73M151 61 158 70M169 59 162 70" stroke={p.leafLight} strokeWidth="1.1"/>
    <path d="M158 44 168 30 165 47" fill="none" stroke="#5f7544" strokeWidth="2" strokeLinecap="round"/>
  </g>;
}

function Dragonfruit({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M158 68c30 0 52 24 52 54 0 32-23 52-52 52s-52-20-52-52c0-30 22-54 52-54Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M158 68c-18 0-34 8-43 22-9 15-8 35 0 51 8 17 24 29 43 33-28-2-50-22-50-52 0-30 22-54 50-54Z" fill={p.light}/>
    <path d="M158 68c30 0 52 24 52 54 0 32-23 52-52 52 19-18 28-48 28-83 0-8-2-16-6-23Z" fill={p.dark}/>
    <path d="M158 68c18 17 26 43 24 70-2 20-10 32-24 36-14-4-22-16-24-36-2-27 6-53 24-70Z" fill={p.mid}/>
    <path d="M112 94C96 80 92 64 98 52c14 4 24 16 26 32Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M204 94c16-14 20-30 14-42-14 4-24 16-26 32Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M113 126c-19 2-34-4-43-16 12-10 28-10 42-2Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M203 126c19 2 34-4 43-16-12-10-28-10-42-2Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M128 156c-12 12-27 16-41 12 6-14 20-22 35-20Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M188 156c12 12 27 16 41 12-6-14-20-22-35-20Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M114 96C125 88 139 84 153 85" fill="none" stroke={p.leafLight} strokeWidth="1.3"/>
    <path d="M124 140c10 9 22 13 34 13" fill="none" stroke={p.light} strokeWidth="1.4" opacity=".7"/>
    <path d="M158 68 158 62" stroke="#5c7b45" strokeWidth="2" strokeLinecap="round"/>
  </g>;
}

function Lemon({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M158 58c6 0 10 7 15 15 12 21 16 48 4 67-7 11-13 16-19 16s-12-5-19-16c-12-19-8-46 4-67 5-8 9-15 15-15Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M158 58c-6 0-10 7-15 15-12 21-16 48-4 67 3 4 6 8 10 11-4-19-1-41 7-62 4-12 6-23 2-31Z" fill={p.light}/>
    <path d="M158 58c6 0 10 7 15 15 12 21 16 48 4 67-3 4-6 8-10 11 4-19 1-41-7-62-4-12-6-23-2-31Z" fill={p.dark}/>
    <path d="M158 58c5 15 6 32 3 49-2 13-4 25-3 37-9-19-9-45 0-66 1-7 1-14 0-20Z" fill={p.mid}/>
    <path d="M156 58 152 43 164 43 162 58Z" fill={p.dark} stroke={p.edge} strokeWidth=".9"/>
    <path d="M158 156 154 169 164 169 161 156Z" fill={p.dark} stroke={p.edge} strokeWidth=".9"/>
    <path d="M164 48C176 34 193 31 205 38 201 52 188 60 172 58Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M165 48C177 44 188 40 199 35" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <path d="M140 88c-4 20-2 39 6 54" fill="none" stroke={p.light} strokeWidth="1.5" opacity=".8"/>
  </g>;
}

function Pineapple({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M112 104c0-19 21-33 46-33s46 14 46 33v38c0 23-20 38-46 38s-46-15-46-38Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M112 104c0-19 21-33 46-33 9 0 18 2 25 6-20 14-31 40-32 76-23-6-39-20-39-37Z" fill={p.light}/>
    <path d="M183 77c12 6 21 16 21 27v38c0 23-20 38-46 38 18-16 27-44 27-78 0-10-1-19-2-25Z" fill={p.dark}/>
    <path d="M158 71c14 12 21 32 21 52 0 22-7 42-21 56-14-14-21-34-21-56 0-20 7-40 21-52Z" fill={p.mid}/>
    <g stroke="#8c6424" strokeWidth="1" opacity=".85">
      <path d="M124 96 158 112 192 96" fill="none"/>
      <path d="M118 120 158 139 198 120" fill="none"/>
      <path d="M119 145 158 164 197 145" fill="none"/>
      <path d="M127 168 158 183 189 168" fill="none"/>
      <path d="M136 82 158 112 136 146" fill="none"/>
      <path d="M180 82 158 112 180 146" fill="none"/>
      <path d="M132 160 158 139 184 160" fill="none"/>
    </g>
    <path d="M158 72 138 30 156 58 146 18 162 56 174 22 166 62 190 38 172 76Z" fill={p.leaf} stroke="#52683e" strokeWidth="1.3"/>
    <path d="M158 70 150 40M158 70 168 48M158 70 180 52" stroke={p.leafLight} strokeWidth="1.2"/>
    <path d="M128 100c4 16 4 34 0 49" fill="none" stroke={p.light} strokeWidth="1.4" opacity=".7"/>
  </g>;
}

function Watermelon({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M158 62 101 158c38 17 76 17 114 0Z" fill={p.base} stroke={p.edge} strokeWidth="1.5"/>
    <path d="M158 62 101 158c13 6 26 10 40 12 8-35 15-71 17-108Z" fill={p.light}/>
    <path d="M158 62c2 37 9 73 17 108 14-2 27-6 40-12Z" fill={p.dark}/>
    <path d="M158 62c-1 38-8 74-17 108 6 1 11 2 17 2s11-1 17-2c-9-34-16-70-17-108Z" fill={p.mid}/>
    <path d="M105 156c35 14 71 14 106 0l-6 11c-31 12-63 12-94 0Z" fill="#6f9258" stroke="#536f41" strokeWidth="1.1"/>
    <path d="M108 158c33 13 67 13 100 0" fill="none" stroke="#d9e3b6" strokeWidth="2"/>
    <path d="M133 100c-3 5-4 9-3 12M168 92c-3 5-4 9-3 12M149 123c-3 5-4 9-3 12M182 121c-3 5-4 9-3 12M137 147c-3 5-4 9-3 12" stroke="#3f3329" strokeWidth="2.4" strokeLinecap="round"/>
    <path d="M158 62 158 70" stroke="#5a7a45" strokeWidth="2" strokeLinecap="round"/>
  </g>;
}

function FruitSculpture({ productId }: { productId: string }) {
  if (productId === 'blueberry') return <>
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
  </>;
  if (productId === 'cherry') return <>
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
  </>;
  if (productId === 'tomato') return <>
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
  </>;
  const p = fruitVisual(productId);
  switch (productId) {
    case 'mango': return <Mango p={p}/>;
    case 'banana': return <Banana p={p}/>;
    case 'apple': return <Apple p={p}/>;
    case 'grape': return <GrapeCluster p={p}/>;
    case 'orange': return <Orange p={p}/>;
    case 'pear': return <Pear p={p}/>;
    case 'kiwi': return <Kiwi p={p}/>;
    case 'strawberry': return <Strawberry p={p}/>;
    case 'dragonfruit': return <Dragonfruit p={p}/>;
    case 'lemon': return <Lemon p={p}/>;
    case 'pineapple': return <Pineapple p={p}/>;
    case 'watermelon': return <Watermelon p={p}/>;
    default: return <Apple p={p}/>;
  }
}

function GrapeCluster({ p }: { p: FruitPalette }) {
  return <g>
    <path d="M157 79 156 58 187 44 181 62 203 54 186 76Z" fill={p.leaf} stroke="#53663d" strokeWidth="1.2"/>
    <path d="M158 63C169 47 186 40 201 45" fill="none" stroke={p.leafLight} strokeWidth="1.4"/>
    <Grape x={128} y={97} r={23} turn={-10} p={p}/>
    <Grape x={160} y={91} r={24} turn={8} p={p}/>
    <Grape x={193} y={101} r={22} turn={-8} p={p}/>
    <Grape x={110} y={125} r={22} turn={12} p={p}/>
    <Grape x={143} y={121} r={25} turn={-6} p={p}/>
    <Grape x={177} y={123} r={24} turn={10} p={p}/>
    <Grape x={208} y={128} r={20} turn={-12} p={p}/>
    <Grape x={127} y={152} r={23} turn={6} p={p}/>
    <Grape x={161} y={150} r={25} turn={-8} p={p}/>
    <Grape x={193} y={153} r={22} turn={9} p={p}/>
  </g>;
}

export default function PaperFruit({ productId, compact = false }: { productId: string; compact?: boolean }) {
  const id = useId().replace(/:/g, '');
  return <svg className={`paper-fruit paper-${productId}`} viewBox="0 0 320 215" aria-hidden="true" focusable="false">
    {!compact && <defs>
      <filter id={`${id}-cast`} x="-40%" y="-50%" width="180%" height="220%">
        <feDropShadow dx="7" dy="10" stdDeviation="5" floodColor="#a27642" floodOpacity=".24"/>
        <feDropShadow dx="1" dy="2" stdDeviation=".7" floodColor="#795b38" floodOpacity=".24"/>
      </filter>
      <filter id={`${id}-fibre`}>
        <feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="3" seed="12" result="grain"/>
        <feColorMatrix in="grain" type="saturate" values="0"/>
        <feBlend in="SourceGraphic" mode="soft-light"/>
      </filter>
    </defs>}
    <path d="M33 168 151 139 287 165 175 204Z" fill="#a88a59" opacity=".12"/>
    <g className="paper-tray" stroke="#ae9870" strokeWidth="1.1">
      <path d="M36 161 147 137 284 158 174 192Z" fill="#e9ddc3"/>
      <path d="M36 161 174 192 174 199 39 168Z" fill="#c4ad83"/>
      <path d="M174 192 284 158 282 165 174 199Z" fill="#d8c6a4"/>
      <path d="M41 161 172 190 278 158" fill="none" stroke="#faf2dd" strokeWidth="2"/>
    </g>
    <g className="paper-sculpture" filter={compact ? undefined : `url(#${id}-cast)`}>
      <FruitSculpture productId={productId}/>
    </g>
    {!compact && <g opacity=".055" filter={`url(#${id}-fibre)`} pointerEvents="none"><path d="M40 160 147 138 281 158 174 191Z" fill="#e6d8ba"/></g>}
  </svg>;
}
