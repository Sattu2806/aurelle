/**
 * Text to mouth shapes. The consultant's face carries the 22 Microsoft visemes as morph
 * targets; this turns a sentence into a timed sequence of them, close enough to read as
 * speech at conversational pace. Speech-synthesis word boundaries re-sync it as it plays.
 */

export const VISEMES = [
  "sil_00",
  "aa_ah_ax_01",
  "aa_02",
  "ao_03",
  "ey_eh_uh_04",
  "er_05",
  "y_iy_ih_ix_06",
  "w_uw_07",
  "ow_08",
  "aw_09",
  "oy_10",
  "ay_11",
  "h_12",
  "r_13",
  "l_14",
  "s_z_15",
  "sh_ch_jh_zh_16",
  "th_dh_17",
  "f_v_18",
  "d_t_n_19",
  "k_g_ng_20",
  "p_b_m_21",
] as const;

export type Viseme = (typeof VISEMES)[number];
export type Cue = { at: number; viseme: Viseme; weight: number; word: number };

const DIGRAPHS: [string, Viseme][] = [
  ["th", "th_dh_17"],
  ["sh", "sh_ch_jh_zh_16"],
  ["ch", "sh_ch_jh_zh_16"],
  ["ng", "k_g_ng_20"],
  ["oo", "w_uw_07"],
  ["ou", "aw_09"],
  ["ow", "ow_08"],
  ["oy", "oy_10"],
  ["oi", "oy_10"],
  ["ai", "ay_11"],
  ["ay", "ey_eh_uh_04"],
  ["ee", "y_iy_ih_ix_06"],
  ["ea", "y_iy_ih_ix_06"],
  ["er", "er_05"],
  ["ph", "f_v_18"],
  ["ck", "k_g_ng_20"],
  ["qu", "k_g_ng_20"],
];

const LETTER: Record<string, Viseme> = {
  a: "aa_ah_ax_01",
  e: "ey_eh_uh_04",
  i: "y_iy_ih_ix_06",
  y: "y_iy_ih_ix_06",
  o: "ow_08",
  u: "w_uw_07",
  w: "w_uw_07",
  b: "p_b_m_21",
  m: "p_b_m_21",
  p: "p_b_m_21",
  f: "f_v_18",
  v: "f_v_18",
  s: "s_z_15",
  z: "s_z_15",
  c: "k_g_ng_20",
  k: "k_g_ng_20",
  g: "k_g_ng_20",
  q: "k_g_ng_20",
  x: "k_g_ng_20",
  j: "sh_ch_jh_zh_16",
  d: "d_t_n_19",
  t: "d_t_n_19",
  n: "d_t_n_19",
  l: "l_14",
  r: "r_13",
  h: "h_12",
};

/** Seconds per sound at a natural speaking rate; vowels hold longer than consonants. */
const VOWEL = 0.085;
const CONSONANT = 0.06;

const isVowel = (v: Viseme) => /^(aa|ao|ey|er|y_|w_|ow|aw|oy|ay)/.test(v);

/** A timeline of mouth shapes for `text`, starting at 0 seconds, plus the start time of each word. */
export function visemeTimeline(text: string, rate = 1) {
  const cues: Cue[] = [];
  const wordStarts: number[] = [];
  let t = 0;
  const words = text.toLowerCase().replace(/₹[\d,]+/g, (m) => "rupees " + m.replace(/\D/g, "").split("").join(" ")).split(/\s+/);
  words.forEach((raw, wi) => {
    const w = raw.replace(/[^a-z0-9']/g, "");
    wordStarts.push(t / rate);
    if (!w) return;
    let i = 0;
    while (i < w.length) {
      const di = DIGRAPHS.find(([d]) => w.startsWith(d, i));
      let v: Viseme | undefined;
      if (di) {
        v = di[1];
        i += 2;
      } else {
        const ch = w[i];
        v = /\d/.test(ch) ? "ey_eh_uh_04" : LETTER[ch];
        i += 1;
        // doubled and silent letters do not make a new shape
        if (ch === "e" && i === w.length && w.length > 3) continue;
      }
      if (!v) continue;
      const last = cues[cues.length - 1];
      if (last && last.viseme === v && last.word === wi) continue;
      cues.push({ at: t / rate, viseme: v, weight: isVowel(v) ? 0.9 : 0.75, word: wi });
      t += isVowel(v) ? VOWEL : CONSONANT;
    }
    // a breath at punctuation, a beat between words
    if (/[.,;:!?]$/.test(raw)) {
      cues.push({ at: t / rate, viseme: "sil_00", weight: 1, word: wi });
      t += /[.!?]$/.test(raw) ? 0.32 : 0.16;
    } else {
      t += 0.035;
    }
  });
  cues.push({ at: t / rate, viseme: "sil_00", weight: 1, word: words.length });
  return { cues, wordStarts, duration: t / rate };
}
