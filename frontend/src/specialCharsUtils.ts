export interface SpecialCharKey {
  id: string;
  char: string;
  name: string;
}

export type PaletteDirection = "ltr" | "rtl";

export interface SpecialCharPalette {
  id: string;
  name: string;
  builtIn?: boolean;
  dir?: PaletteDirection;
  keys: SpecialCharKey[];
}

export interface SpecialCharStore {
  palettes: SpecialCharPalette[];
  activePaletteId: string;
  recentChars: SpecialCharKey[];
}

const STORAGE_KEY = "teipress.specialChars.v1";
const MAX_RECENT_CHARS = 12;

function k(id: string, char: string, name: string): SpecialCharKey {
  return { id, char, name };
}

export const BUILT_IN_CHAR_PALETTES: SpecialCharPalette[] = [
  {
    id: "medieval-latin",
    name: "Medieval & Paleography",
    builtIn: true,
    keys: [
      k("long-s", "\u017F", "Long s"),
      k("ae", "\u00E6", "Latin small letter ae"),
      k("AE", "\u00C6", "Latin capital letter AE"),
      k("oe", "\u0153", "Latin small ligature oe"),
      k("OE", "\u0152", "Latin capital ligature OE"),
      k("thorn", "\u00FE", "Latin small letter thorn"),
      k("THORN", "\u00DE", "Latin capital letter Thorn"),
      k("eth", "\u00F0", "Latin small letter eth"),
      k("ETH", "\u00D0", "Latin capital letter Eth"),
      k("yogh", "\u021D", "Latin small letter yogh"),
      k("wynn", "\u01BF", "Latin letter wynn"),
      k("tironian-et", "\u204A", "Tironian sign et"),
      k("p-stroke", "\uA751", "Latin small letter p with stroke through descender (per/par)"),
      k("p-flourish", "\uA753", "Latin small letter p with flourish (pro)"),
      k("q-stroke", "\uA759", "Latin small letter q with diagonal stroke (quod)"),
      k("mod-us", "\uA770", "Modifier letter us"),
      k("comb-macron", "\u0304", "Combining macron (abbreviation bar)"),
      k("comb-tilde", "\u0303", "Combining tilde (nasal suspension)"),
      k("comb-dot-above", "\u0307", "Combining dot above"),
      k("comb-dot-below", "\u0323", "Combining dot below (subpunct / uncertain)"),
      k("pilcrow", "\u00B6", "Pilcrow sign"),
      k("section", "\u00A7", "Section sign"),
      k("dagger", "\u2020", "Dagger (crux)"),
      k("ddagger", "\u2021", "Double dagger"),
      k("half-l", "\u2E22", "Top left half bracket"),
      k("half-r", "\u2E23", "Top right half bracket"),
      k("angle-l", "\u27E8", "Editorial left angle bracket"),
      k("angle-r", "\u27E9", "Editorial right angle bracket"),
      k("dbl-sq-l", "\u27E6", "Editorial left double square bracket"),
      k("dbl-sq-r", "\u27E7", "Editorial right double square bracket"),
    ],
  },
  {
    id: "polytonic-greek",
    name: "Polytonic Greek",
    builtIn: true,
    keys: [
      k("gr-a", "\u03B1", "Alpha"),
      k("gr-b", "\u03B2", "Beta"),
      k("gr-g", "\u03B3", "Gamma"),
      k("gr-d", "\u03B4", "Delta"),
      k("gr-e", "\u03B5", "Epsilon"),
      k("gr-z", "\u03B6", "Zeta"),
      k("gr-h", "\u03B7", "Eta"),
      k("gr-th", "\u03B8", "Theta"),
      k("gr-i", "\u03B9", "Iota"),
      k("gr-k", "\u03BA", "Kappa"),
      k("gr-l", "\u03BB", "Lambda"),
      k("gr-m", "\u03BC", "Mu"),
      k("gr-n", "\u03BD", "Nu"),
      k("gr-x", "\u03BE", "Xi"),
      k("gr-o", "\u03BF", "Omicron"),
      k("gr-p", "\u03C0", "Pi"),
      k("gr-r", "\u03C1", "Rho"),
      k("gr-s", "\u03C3", "Sigma"),
      k("gr-sf", "\u03C2", "Final sigma"),
      k("gr-t", "\u03C4", "Tau"),
      k("gr-u", "\u03C5", "Upsilon"),
      k("gr-ph", "\u03C6", "Phi"),
      k("gr-ch", "\u03C7", "Chi"),
      k("gr-ps", "\u03C8", "Psi"),
      k("gr-w", "\u03C9", "Omega"),
      k("gr-a-sm", "\u1F00", "Alpha with psili (smooth)"),
      k("gr-a-rg", "\u1F01", "Alpha with dasia (rough)"),
      k("gr-a-ox", "\u1F04", "Alpha with psili and oxia"),
      k("gr-e-sm", "\u1F10", "Epsilon with psili"),
      k("gr-e-rg", "\u1F11", "Epsilon with dasia"),
      k("gr-h-sm", "\u1F20", "Eta with psili"),
      k("gr-h-rg", "\u1F21", "Eta with dasia"),
      k("gr-i-sm", "\u1F30", "Iota with psili"),
      k("gr-i-rg", "\u1F31", "Iota with dasia"),
      k("gr-o-sm", "\u1F40", "Omicron with psili"),
      k("gr-o-rg", "\u1F41", "Omicron with dasia"),
      k("gr-u-sm", "\u1F50", "Upsilon with psili"),
      k("gr-u-rg", "\u1F51", "Upsilon with dasia"),
      k("gr-w-sm", "\u1F60", "Omega with psili"),
      k("gr-w-rg", "\u1F61", "Omega with dasia"),
      k("gr-ai", "\u1FB3", "Alpha with ypogegrammeni"),
      k("gr-hi", "\u1FC3", "Eta with ypogegrammeni"),
      k("gr-wi", "\u1FF3", "Omega with ypogegrammeni"),
      k("gr-ano", "\u0387", "Greek ano teleia"),
    ],
  },
  {
    id: "koine-greek",
    name: "Koine Greek",
    builtIn: true,
    dir: "ltr",
    keys: [
      // Lowercase alphabet (with final & lunate sigma)
      k("ko-a", "\u03B1", "Alpha"),
      k("ko-b", "\u03B2", "Beta"),
      k("ko-g", "\u03B3", "Gamma"),
      k("ko-d", "\u03B4", "Delta"),
      k("ko-e", "\u03B5", "Epsilon"),
      k("ko-z", "\u03B6", "Zeta"),
      k("ko-h", "\u03B7", "Eta"),
      k("ko-th", "\u03B8", "Theta"),
      k("ko-i", "\u03B9", "Iota"),
      k("ko-k", "\u03BA", "Kappa"),
      k("ko-l", "\u03BB", "Lambda"),
      k("ko-m", "\u03BC", "Mu"),
      k("ko-n", "\u03BD", "Nu"),
      k("ko-x", "\u03BE", "Xi"),
      k("ko-o", "\u03BF", "Omicron"),
      k("ko-p", "\u03C0", "Pi"),
      k("ko-r", "\u03C1", "Rho"),
      k("ko-s", "\u03C3", "Sigma"),
      k("ko-sf", "\u03C2", "Final sigma"),
      k("ko-sl", "\u03F2", "Lunate sigma (papyri/uncials)"),
      k("ko-t", "\u03C4", "Tau"),
      k("ko-u", "\u03C5", "Upsilon"),
      k("ko-ph", "\u03C6", "Phi"),
      k("ko-ch", "\u03C7", "Chi"),
      k("ko-ps", "\u03C8", "Psi"),
      k("ko-w", "\u03C9", "Omega"),
      // Uppercase alphabet (proper names & nomina sacra)
      k("ko-A", "\u0391", "Capital Alpha"),
      k("ko-B", "\u0392", "Capital Beta"),
      k("ko-G", "\u0393", "Capital Gamma"),
      k("ko-D", "\u0394", "Capital Delta"),
      k("ko-E", "\u0395", "Capital Epsilon"),
      k("ko-Z", "\u0396", "Capital Zeta"),
      k("ko-H", "\u0397", "Capital Eta"),
      k("ko-Th", "\u0398", "Capital Theta"),
      k("ko-I", "\u0399", "Capital Iota"),
      k("ko-K", "\u039A", "Capital Kappa"),
      k("ko-L", "\u039B", "Capital Lambda"),
      k("ko-M", "\u039C", "Capital Mu"),
      k("ko-N", "\u039D", "Capital Nu"),
      k("ko-X", "\u039E", "Capital Xi"),
      k("ko-O", "\u039F", "Capital Omicron"),
      k("ko-P", "\u03A0", "Capital Pi"),
      k("ko-R", "\u03A1", "Capital Rho"),
      k("ko-S", "\u03A3", "Capital Sigma"),
      k("ko-SL", "\u03F9", "Capital Lunate Sigma"),
      k("ko-T", "\u03A4", "Capital Tau"),
      k("ko-U", "\u03A5", "Capital Upsilon"),
      k("ko-Ph", "\u03A6", "Capital Phi"),
      k("ko-Ch", "\u03A7", "Capital Chi"),
      k("ko-Ps", "\u03A8", "Capital Psi"),
      k("ko-W", "\u03A9", "Capital Omega"),
      // Precomposed accented vowels, breathings, iota subscript & rough rho (NFC-canonical)
      k("ko-a-ac", "\u03AC", "Alpha with acute (oxia/tonos)"),
      k("ko-a-gr", "\u1F70", "Alpha with grave (varia)"),
      k("ko-a-ci", "\u1FB6", "Alpha with circumflex (perispomeni)"),
      k("ko-a-sm", "\u1F00", "Alpha with smooth breathing (psili)"),
      k("ko-a-rg", "\u1F01", "Alpha with rough breathing (dasia)"),
      k("ko-a-is", "\u1FB3", "Alpha with iota subscript"),
      k("ko-e-ac", "\u03AD", "Epsilon with acute"),
      k("ko-e-gr", "\u1F72", "Epsilon with grave"),
      k("ko-e-sm", "\u1F10", "Epsilon with smooth breathing"),
      k("ko-e-rg", "\u1F11", "Epsilon with rough breathing"),
      k("ko-h-ac", "\u03AE", "Eta with acute"),
      k("ko-h-gr", "\u1F74", "Eta with grave"),
      k("ko-h-ci", "\u1FC6", "Eta with circumflex"),
      k("ko-h-sm", "\u1F20", "Eta with smooth breathing"),
      k("ko-h-rg", "\u1F21", "Eta with rough breathing"),
      k("ko-h-is", "\u1FC3", "Eta with iota subscript"),
      k("ko-i-ac", "\u03AF", "Iota with acute"),
      k("ko-i-gr", "\u1F76", "Iota with grave"),
      k("ko-i-ci", "\u1FD6", "Iota with circumflex"),
      k("ko-i-di", "\u03CA", "Iota with diaeresis"),
      k("ko-i-sm", "\u1F30", "Iota with smooth breathing"),
      k("ko-i-rg", "\u1F31", "Iota with rough breathing"),
      k("ko-o-ac", "\u03CC", "Omicron with acute"),
      k("ko-o-gr", "\u1F78", "Omicron with grave"),
      k("ko-o-sm", "\u1F40", "Omicron with smooth breathing"),
      k("ko-o-rg", "\u1F41", "Omicron with rough breathing"),
      k("ko-u-ac", "\u03CD", "Upsilon with acute"),
      k("ko-u-gr", "\u1F7A", "Upsilon with grave"),
      k("ko-u-ci", "\u1FE6", "Upsilon with circumflex"),
      k("ko-u-di", "\u03CB", "Upsilon with diaeresis"),
      k("ko-u-sm", "\u1F50", "Upsilon with smooth breathing"),
      k("ko-u-rg", "\u1F51", "Upsilon with rough breathing"),
      k("ko-w-ac", "\u03CE", "Omega with acute"),
      k("ko-w-gr", "\u1F7C", "Omega with grave"),
      k("ko-w-ci", "\u1FF6", "Omega with circumflex"),
      k("ko-w-sm", "\u1F60", "Omega with smooth breathing"),
      k("ko-w-rg", "\u1F61", "Omega with rough breathing"),
      k("ko-w-is", "\u1FF3", "Omega with iota subscript"),
      k("ko-r-rg", "\u1FE5", "Rho with rough breathing"),
      // Combining Greek diacritics & nomina sacra overline
      k("ko-c-sm", "\u0313", "Combining smooth breathing (psili)"),
      k("ko-c-rg", "\u0314", "Combining rough breathing (dasia)"),
      k("ko-c-ac", "\u0301", "Combining acute accent"),
      k("ko-c-gr", "\u0300", "Combining grave accent"),
      k("ko-c-ci", "\u0342", "Combining Greek circumflex (perispomeni)"),
      k("ko-c-di", "\u0308", "Combining diaeresis (dialytika)"),
      k("ko-c-is", "\u0345", "Combining iota subscript (ypogegrammeni)"),
      k("ko-c-ov", "\u0305", "Combining overline (nomina sacra bar)"),
      // Koine & manuscript punctuation
      k("ko-ano", "\u0387", "Greek ano teleia (raised dot)"),
      k("ko-q", "\u037E", "Greek question mark (erotimatiko)"),
      k("ko-apos", "\u02BC", "Elision apostrophe / koronis"),
    ],
  },
  {
    id: "european-diacritics",
    name: "European Diacritics",
    builtIn: true,
    keys: [
      k("eu-ag", "\u00E0", "a grave"),
      k("eu-aa", "\u00E1", "a acute"),
      k("eu-ac", "\u00E2", "a circumflex"),
      k("eu-ad", "\u00E4", "a diaeresis"),
      k("eu-at", "\u00E3", "a tilde"),
      k("eu-ar", "\u00E5", "a ring above"),
      k("eu-cc", "\u00E7", "c cedilla"),
      k("eu-eg", "\u00E8", "e grave"),
      k("eu-ea", "\u00E9", "e acute"),
      k("eu-ec", "\u00EA", "e circumflex"),
      k("eu-ed", "\u00EB", "e diaeresis"),
      k("eu-ig", "\u00EC", "i grave"),
      k("eu-ia", "\u00ED", "i acute"),
      k("eu-ic", "\u00EE", "i circumflex"),
      k("eu-id", "\u00EF", "i diaeresis"),
      k("eu-nt", "\u00F1", "n tilde"),
      k("eu-og", "\u00F2", "o grave"),
      k("eu-oa", "\u00F3", "o acute"),
      k("eu-oc", "\u00F4", "o circumflex"),
      k("eu-od", "\u00F6", "o diaeresis"),
      k("eu-os", "\u00F8", "o with stroke"),
      k("eu-ug", "\u00F9", "u grave"),
      k("eu-ua", "\u00FA", "u acute"),
      k("eu-uc", "\u00FB", "u circumflex"),
      k("eu-ud", "\u00FC", "u diaeresis"),
      k("eu-sz", "\u00DF", "German sharp s (eszett)"),
      k("eu-SZ", "\u1E9E", "Capital sharp S"),
      k("eu-ls", "\u0142", "l with stroke"),
      k("eu-ccr", "\u010D", "c caron"),
      k("eu-scr", "\u0161", "s caron"),
      k("eu-zcr", "\u017E", "z caron"),
      k("eu-rcr", "\u0159", "r caron"),
      k("eu-gl", "\u00AB", "Left guillemet"),
      k("eu-gr", "\u00BB", "Right guillemet"),
    ],
  },
  {
    id: "celtic-languages",
    name: "Celtic (Irish, Welsh, Gaelic, Breton)",
    builtIn: true,
    dir: "ltr",
    keys: [
      // Irish & Scottish Gaelic acute (síneadh fada)
      k("cel-aa", "\u00E1", "a acute (fada)"),
      k("cel-ea", "\u00E9", "e acute (fada)"),
      k("cel-ia", "\u00ED", "i acute (fada)"),
      k("cel-oa", "\u00F3", "o acute (fada)"),
      k("cel-ua", "\u00FA", "u acute (fada)"),
      k("cel-AA", "\u00C1", "Capital A acute"),
      k("cel-EA", "\u00C9", "Capital E acute"),
      k("cel-IA", "\u00CD", "Capital I acute"),
      k("cel-OA", "\u00D3", "Capital O acute"),
      k("cel-UA", "\u00DA", "Capital U acute"),
      // Scottish Gaelic & Breton grave
      k("cel-ag", "\u00E0", "a grave"),
      k("cel-eg", "\u00E8", "e grave"),
      k("cel-ig", "\u00EC", "i grave"),
      k("cel-og", "\u00F2", "o grave"),
      k("cel-ug", "\u00F9", "u grave"),
      k("cel-AG", "\u00C0", "Capital A grave"),
      k("cel-EG", "\u00C8", "Capital E grave"),
      k("cel-IG", "\u00CC", "Capital I grave"),
      k("cel-OG", "\u00D2", "Capital O grave"),
      k("cel-UG", "\u00D9", "Capital U grave"),
      // Welsh circumflex (to bach) & diaeresis
      k("cel-ac", "\u00E2", "a circumflex"),
      k("cel-ec", "\u00EA", "e circumflex"),
      k("cel-ic", "\u00EE", "i circumflex"),
      k("cel-oc", "\u00F4", "o circumflex"),
      k("cel-uc", "\u00FB", "u circumflex"),
      k("cel-wc", "\u0175", "w circumflex (Welsh)"),
      k("cel-yc", "\u0177", "y circumflex (Welsh)"),
      k("cel-WC", "\u0174", "Capital W circumflex (Welsh)"),
      k("cel-YC", "\u0176", "Capital Y circumflex (Welsh)"),
      k("cel-ad", "\u00E4", "a diaeresis"),
      k("cel-ed", "\u00EB", "e diaeresis"),
      k("cel-id", "\u00EF", "i diaeresis"),
      k("cel-od", "\u00F6", "o diaeresis"),
      k("cel-ud", "\u00FC", "u diaeresis"),
      k("cel-wd", "\u1E85", "w diaeresis (Welsh)"),
      k("cel-yd", "\u00FF", "y diaeresis (Welsh)"),
      // Breton & Manx
      k("cel-nt", "\u00F1", "n tilde (Breton)"),
      k("cel-NT", "\u00D1", "Capital N tilde (Breton)"),
      k("cel-cc", "\u00E7", "c cedilla (Manx çh)"),
      k("cel-CC", "\u00C7", "Capital C cedilla (Manx)"),
      k("cel-apos", "\u02BC", "Modifier apostrophe (Breton cʼh)"),
      // Traditional Gaelic / Old & Middle Irish lenition (ponc séimhithe)
      k("cel-bd", "\u1E03", "b with dot above (lenited b)"),
      k("cel-cd", "\u010B", "c with dot above (lenited c)"),
      k("cel-dd", "\u1E0B", "d with dot above (lenited d)"),
      k("cel-fd", "\u1E1F", "f with dot above (lenited f)"),
      k("cel-gd", "\u0121", "g with dot above (lenited g)"),
      k("cel-md", "\u1E41", "m with dot above (lenited m)"),
      k("cel-pd", "\u1E57", "p with dot above (lenited p)"),
      k("cel-sd", "\u1E61", "s with dot above (lenited s)"),
      k("cel-td", "\u1E6B", "t with dot above (lenited t)"),
      k("cel-BD", "\u1E02", "Capital B with dot above"),
      k("cel-CD", "\u010A", "Capital C with dot above"),
      k("cel-DD", "\u1E0A", "Capital D with dot above"),
      k("cel-FD", "\u1E1E", "Capital F with dot above"),
      k("cel-GD", "\u0120", "Capital G with dot above"),
      k("cel-MD", "\u1E40", "Capital M with dot above"),
      k("cel-PD", "\u1E56", "Capital P with dot above"),
      k("cel-SD", "\u1E60", "Capital S with dot above"),
      k("cel-TD", "\u1E6A", "Capital T with dot above"),
      // Insular Irish & Middle Welsh manuscript glyphs
      k("cel-et", "\u204A", "Tironian et (Irish agus/ocus)"),
      k("cel-ins-d", "\uA77A", "Insular d"),
      k("cel-ins-f", "\uA77C", "Insular f"),
      k("cel-ins-g", "\u1D79", "Insular g"),
      k("cel-ins-r", "\uA783", "Insular r"),
      k("cel-ins-s", "\uA785", "Insular s"),
      k("cel-ins-t", "\uA787", "Insular t"),
      k("cel-mw-v", "\u1EFD", "Middle Welsh v"),
      k("cel-mw-V", "\u1EFC", "Capital Middle Welsh V"),
      k("cel-mw-y", "\u1EFF", "Middle Welsh y with loop"),
      k("cel-mw-Y", "\u1EFE", "Capital Middle Welsh Y with loop"),
      k("cel-c-dot", "\u0307", "Combining dot above (ponc séimhithe)"),
    ],
  },
  {
    id: "medieval-celtic",
    name: "Medieval Celtic",
    builtIn: true,
    dir: "ltr",
    keys: [
      // Old & Middle Irish vowels & preverb separator
      k("mcel-dot", "\u00B7", "Middle dot (Old Irish preverb separator, e.g. as·beir)"),
      k("mcel-aa", "\u00E1", "a acute (fada)"),
      k("mcel-ea", "\u00E9", "e acute (fada)"),
      k("mcel-ia", "\u00ED", "i acute (fada)"),
      k("mcel-oa", "\u00F3", "o acute (fada)"),
      k("mcel-ua", "\u00FA", "u acute (fada)"),
      k("mcel-ae", "\u00E6", "Latin small letter ae"),
      k("mcel-oe", "\u0153", "Latin small ligature oe"),
      // Old & Middle Irish lenition (ponc séimhithe)
      k("mcel-bd", "\u1E03", "b with dot above (lenited b)"),
      k("mcel-cd", "\u010B", "c with dot above (lenited c)"),
      k("mcel-dd", "\u1E0B", "d with dot above (lenited d)"),
      k("mcel-fd", "\u1E1F", "f with dot above (lenited f)"),
      k("mcel-gd", "\u0121", "g with dot above (lenited g)"),
      k("mcel-md", "\u1E41", "m with dot above (lenited m)"),
      k("mcel-pd", "\u1E57", "p with dot above (lenited p)"),
      k("mcel-sd", "\u1E61", "s with dot above (lenited s)"),
      k("mcel-td", "\u1E6B", "t with dot above (lenited t)"),
      // Insular manuscript letterforms
      k("mcel-ins-d", "\uA77A", "Insular d"),
      k("mcel-ins-f", "\uA77C", "Insular f"),
      k("mcel-ins-g", "\u1D79", "Insular g"),
      k("mcel-ins-r", "\uA783", "Insular r"),
      k("mcel-ins-s", "\uA785", "Insular s"),
      k("mcel-ins-t", "\uA787", "Insular t"),
      k("mcel-long-s", "\u017F", "Long s"),
      // Middle Welsh & Middle Cornish manuscript letters
      k("mcel-mw-ll", "\u1EFB", "Middle Welsh ll"),
      k("mcel-mw-LL", "\u1EFA", "Capital Middle Welsh LL"),
      k("mcel-mw-v", "\u1EFD", "Middle Welsh v"),
      k("mcel-mw-V", "\u1EFC", "Capital Middle Welsh V"),
      k("mcel-mw-y", "\u1EFF", "Middle Welsh y with loop"),
      k("mcel-mw-Y", "\u1EFE", "Capital Middle Welsh Y with loop"),
      k("mcel-wynn", "\u01BF", "Wynn (Early Middle Welsh / Cornish)"),
      k("mcel-WYNN", "\u01F7", "Capital Wynn"),
      k("mcel-yogh", "\u021D", "Yogh (Middle Cornish)"),
      k("mcel-YOGH", "\u021C", "Capital Yogh"),
      k("mcel-thorn", "\u00FE", "Thorn"),
      k("mcel-THORN", "\u00DE", "Capital Thorn"),
      k("mcel-eth", "\u00F0", "Eth"),
      k("mcel-ETH", "\u00D0", "Capital Eth"),
      k("mcel-wc", "\u0175", "w circumflex"),
      k("mcel-yc", "\u0177", "y circumflex"),
      // Insular & medieval scribal abbreviations
      k("mcel-et", "\u204A", "Tironian et (ocus / agus)"),
      k("mcel-p-str", "\uA751", "p with stroke (per / par)"),
      k("mcel-p-fl", "\uA753", "p with flourish (pro)"),
      k("mcel-q-str", "\uA759", "q with diagonal stroke (quod)"),
      k("mcel-con", "\uA76F", "Con abbreviation"),
      k("mcel-us", "\uA770", "Modifier letter us"),
      // Combining suspension, lenition & subpunct marks
      k("mcel-c-mac", "\u0304", "Combining macron (nasal / m-stroke suspension)"),
      k("mcel-c-til", "\u0303", "Combining tilde (suspension mark)"),
      k("mcel-c-dot", "\u0307", "Combining dot above (ponc séimhithe / delendum)"),
      k("mcel-c-sub", "\u0323", "Combining dot below (subpunct / uncertain)"),
    ],
  },
  {
    id: "ogham",
    name: "Ogham (Early Irish / Celtic)",
    builtIn: true,
    dir: "ltr",
    keys: [
      k("ogh-sp", "\u1680", "Ogham space mark"),
      k("ogh-b", "\u1681", "Beith (B)"),
      k("ogh-l", "\u1682", "Luis (L)"),
      k("ogh-f", "\u1683", "Fearn (F/V)"),
      k("ogh-s", "\u1684", "Sail (S)"),
      k("ogh-n", "\u1685", "Nion (N)"),
      k("ogh-h", "\u1686", "Uath (H)"),
      k("ogh-d", "\u1687", "Dair (D)"),
      k("ogh-t", "\u1688", "Tinne (T)"),
      k("ogh-c", "\u1689", "Coll (C)"),
      k("ogh-q", "\u168A", "Ceirt (Q)"),
      k("ogh-m", "\u168B", "Muin (M)"),
      k("ogh-g", "\u168C", "Gort (G)"),
      k("ogh-ng", "\u168D", "Ngeadal (NG)"),
      k("ogh-st", "\u168E", "Straif (Z/ST)"),
      k("ogh-r", "\u168F", "Ruis (R)"),
      k("ogh-a", "\u1690", "Ailm (A)"),
      k("ogh-o", "\u1691", "Onn (O)"),
      k("ogh-u", "\u1692", "Ur (U)"),
      k("ogh-e", "\u1693", "Eadhadh (E)"),
      k("ogh-i", "\u1694", "Iodhadh (I)"),
      k("ogh-ea", "\u1695", "Eabhadh (EA)"),
      k("ogh-oi", "\u1696", "Or (OI)"),
      k("ogh-ui", "\u1697", "Uilleann (UI)"),
      k("ogh-io", "\u1698", "Ifin (IO/P)"),
      k("ogh-ae", "\u1699", "Eamhancholl (AE/X)"),
      k("ogh-pe", "\u169A", "Peith (P)"),
      k("ogh-fl", "\u169B", "Ogham feather mark (start)"),
      k("ogh-fr", "\u169C", "Ogham reversed feather mark (end)"),
    ],
  },
  {
    id: "hebrew-rtl",
    name: "Hebrew (RTL)",
    builtIn: true,
    dir: "rtl",
    keys: [
      k("heb-alef", "\u05D0", "Alef"),
      k("heb-bet", "\u05D1", "Bet"),
      k("heb-gimel", "\u05D2", "Gimel"),
      k("heb-dalet", "\u05D3", "Dalet"),
      k("heb-he", "\u05D4", "He"),
      k("heb-vav", "\u05D5", "Vav"),
      k("heb-zayin", "\u05D6", "Zayin"),
      k("heb-het", "\u05D7", "Het"),
      k("heb-tet", "\u05D8", "Tet"),
      k("heb-yod", "\u05D9", "Yod"),
      k("heb-kaf", "\u05DB", "Kaf"),
      k("heb-kaf-final", "\u05DA", "Final Kaf (sofit)"),
      k("heb-lamed", "\u05DC", "Lamed"),
      k("heb-mem", "\u05DE", "Mem"),
      k("heb-mem-final", "\u05DD", "Final Mem (sofit)"),
      k("heb-nun", "\u05E0", "Nun"),
      k("heb-nun-final", "\u05DF", "Final Nun (sofit)"),
      k("heb-samekh", "\u05E1", "Samekh"),
      k("heb-ayin", "\u05E2", "Ayin"),
      k("heb-pe", "\u05E4", "Pe"),
      k("heb-pe-final", "\u05E3", "Final Pe (sofit)"),
      k("heb-tsadi", "\u05E6", "Tsadi"),
      k("heb-tsadi-final", "\u05E5", "Final Tsadi (sofit)"),
      k("heb-qof", "\u05E7", "Qof"),
      k("heb-resh", "\u05E8", "Resh"),
      k("heb-shin", "\u05E9", "Shin / Sin"),
      k("heb-tav", "\u05EA", "Tav"),
      k("heb-qamats", "\u05B8", "Point Qamats"),
      k("heb-patah", "\u05B7", "Point Patah"),
      k("heb-tsere", "\u05B5", "Point Tsere"),
      k("heb-segol", "\u05B6", "Point Segol"),
      k("heb-hiriq", "\u05B4", "Point Hiriq"),
      k("heb-holam", "\u05B9", "Point Holam"),
      k("heb-qubuts", "\u05BB", "Point Qubuts"),
      k("heb-shva", "\u05B0", "Point Sheva"),
      k("heb-dagesh", "\u05BC", "Point Dagesh / Mapiq"),
      k("heb-shin-dot", "\u05C1", "Point Shin dot"),
      k("heb-sin-dot", "\u05C2", "Point Sin dot"),
      k("heb-rafe", "\u05BF", "Point Rafe"),
      k("heb-maqaf", "\u05BE", "Punctuation Maqaf"),
      k("heb-sof-pasuq", "\u05C3", "Punctuation Sof Pasuq"),
      k("heb-geresh", "\u05F3", "Punctuation Geresh"),
      k("heb-gershayim", "\u05F4", "Punctuation Gershayim"),
    ],
  },
  {
    id: "arabic-rtl",
    name: "Arabic (RTL)",
    builtIn: true,
    dir: "rtl",
    keys: [
      k("ar-alef", "\u0627", "Alef"),
      k("ar-beh", "\u0628", "Beh"),
      k("ar-teh", "\u062A", "Teh"),
      k("ar-theh", "\u062B", "Theh"),
      k("ar-jeem", "\u062C", "Jeem"),
      k("ar-hah", "\u062D", "Hah"),
      k("ar-khah", "\u062E", "Khah"),
      k("ar-dal", "\u062F", "Dal"),
      k("ar-thal", "\u0630", "Thal"),
      k("ar-reh", "\u0631", "Reh"),
      k("ar-zain", "\u0632", "Zain"),
      k("ar-seen", "\u0633", "Seen"),
      k("ar-sheen", "\u0634", "Sheen"),
      k("ar-sad", "\u0635", "Sad"),
      k("ar-dad", "\u0636", "Dad"),
      k("ar-tah", "\u0637", "Tah"),
      k("ar-zah", "\u0638", "Zah"),
      k("ar-ain", "\u0639", "Ain"),
      k("ar-ghain", "\u063A", "Ghain"),
      k("ar-feh", "\u0641", "Feh"),
      k("ar-qaf", "\u0642", "Qaf"),
      k("ar-kaf", "\u0643", "Kaf"),
      k("ar-lam", "\u0644", "Lam"),
      k("ar-meem", "\u0645", "Meem"),
      k("ar-noon", "\u0646", "Noon"),
      k("ar-heh", "\u0647", "Heh"),
      k("ar-waw", "\u0648", "Waw"),
      k("ar-yeh", "\u064A", "Yeh"),
      k("ar-teh-marbuta", "\u0629", "Teh Marbuta"),
      k("ar-alef-maksura", "\u0649", "Alef Maksura"),
      k("ar-hamza", "\u0621", "Hamza"),
      k("ar-alef-hamza-above", "\u0623", "Alef with Hamza above"),
      k("ar-alef-hamza-below", "\u0625", "Alef with Hamza below"),
      k("ar-alef-madda", "\u0622", "Alef with Madda above"),
      k("ar-waw-hamza", "\u0624", "Waw with Hamza above"),
      k("ar-yeh-hamza", "\u0626", "Yeh with Hamza above"),
      k("ar-fatha", "\u064E", "Fatha"),
      k("ar-damma", "\u064F", "Damma"),
      k("ar-kasra", "\u0650", "Kasra"),
      k("ar-sukun", "\u0652", "Sukun"),
      k("ar-shadda", "\u0651", "Shadda"),
      k("ar-fathatan", "\u064B", "Fathatan"),
      k("ar-dammatan", "\u064C", "Dammatan"),
      k("ar-kasratan", "\u064D", "Kasratan"),
      k("ar-dagger-alef", "\u0670", "Superscript Alef"),
      k("ar-tatweel", "\u0640", "Tatweel (kashida)"),
      k("ar-comma", "\u060C", "Arabic comma"),
      k("ar-semicolon", "\u061B", "Arabic semicolon"),
      k("ar-question", "\u061F", "Arabic question mark"),
    ],
  },
  {
    id: "syriac-aramaic-rtl",
    name: "Syriac / Aramaic (RTL)",
    builtIn: true,
    dir: "rtl",
    keys: [
      k("syr-alaph", "\u0710", "Syriac Alaph"),
      k("syr-beth", "\u0712", "Syriac Beth"),
      k("syr-gamal", "\u0713", "Syriac Gamal"),
      k("syr-dalath", "\u0715", "Syriac Dalath"),
      k("syr-he", "\u0717", "Syriac He"),
      k("syr-waw", "\u0718", "Syriac Waw"),
      k("syr-zain", "\u0719", "Syriac Zain"),
      k("syr-heth", "\u071A", "Syriac Heth"),
      k("syr-teth", "\u071B", "Syriac Teth"),
      k("syr-yudh", "\u071D", "Syriac Yudh"),
      k("syr-kaph", "\u071F", "Syriac Kaph"),
      k("syr-lamadh", "\u0720", "Syriac Lamadh"),
      k("syr-mim", "\u0721", "Syriac Mim"),
      k("syr-nun", "\u0722", "Syriac Nun"),
      k("syr-semkath", "\u0723", "Syriac Semkath"),
      k("syr-semkath-final", "\u0724", "Syriac Final Semkath"),
      k("syr-e", "\u0725", "Syriac E"),
      k("syr-pe", "\u0726", "Syriac Pe"),
      k("syr-sadhe", "\u0728", "Syriac Sadhe"),
      k("syr-qaph", "\u0729", "Syriac Qaph"),
      k("syr-rish", "\u072A", "Syriac Rish"),
      k("syr-shin", "\u072B", "Syriac Shin"),
      k("syr-taw", "\u072C", "Syriac Taw"),
      k("syr-pthaha-above", "\u0730", "Pthaha above"),
      k("syr-pthaha-below", "\u0731", "Pthaha below"),
      k("syr-pthaha-dotted", "\u0732", "Pthaha dotted"),
      k("syr-zqapha-above", "\u0733", "Zqapha above"),
      k("syr-zqapha-dotted", "\u0735", "Zqapha dotted"),
      k("syr-rbasa-above", "\u0736", "Rbasa above"),
      k("syr-zlama-horiz", "\u0738", "Dotted Zlama horizontal"),
      k("syr-zlama-ang", "\u0739", "Dotted Zlama angular"),
      k("syr-hbasa-above", "\u073A", "Hbasa above"),
      k("syr-hbasa-dotted", "\u073C", "Hbasa-Esasa dotted"),
      k("syr-esasa-above", "\u073D", "Esasa above"),
      k("syr-rwaha", "\u073F", "Rwaha"),
      k("syr-qushshaya", "\u0741", "Qushshaya (hard dot)"),
      k("syr-rukkakha", "\u0742", "Rukkakha (soft dot)"),
      k("syr-seyame", "\u0308", "Seyame (plural dots)"),
      k("syr-eop", "\u0700", "Syriac end of paragraph"),
      k("syr-stop-sup", "\u0701", "Supralinear full stop"),
      k("syr-stop-sub", "\u0702", "Sublinear full stop"),
      k("syr-colon-sup", "\u0703", "Supralinear colon"),
      k("syr-colon-sub", "\u0704", "Sublinear colon"),
      k("syr-colon-l", "\u0706", "Colon skewed left"),
      k("syr-colon-r", "\u0707", "Colon skewed right"),
      k("syr-contraction", "\u070A", "Syriac contraction"),
    ],
  },
  {
    id: "imperial-aramaic-rtl",
    name: "Imperial Aramaic (RTL)",
    builtIn: true,
    dir: "rtl",
    keys: [
      k("arc-aleph", "\u{10840}", "Imperial Aramaic Aleph"),
      k("arc-beth", "\u{10841}", "Imperial Aramaic Beth"),
      k("arc-gimel", "\u{10842}", "Imperial Aramaic Gimel"),
      k("arc-daleth", "\u{10843}", "Imperial Aramaic Daleth"),
      k("arc-he", "\u{10844}", "Imperial Aramaic He"),
      k("arc-waw", "\u{10845}", "Imperial Aramaic Waw"),
      k("arc-zayin", "\u{10846}", "Imperial Aramaic Zayin"),
      k("arc-heth", "\u{10847}", "Imperial Aramaic Heth"),
      k("arc-teth", "\u{10848}", "Imperial Aramaic Teth"),
      k("arc-yodh", "\u{10849}", "Imperial Aramaic Yodh"),
      k("arc-kaph", "\u{1084A}", "Imperial Aramaic Kaph"),
      k("arc-lamedh", "\u{1084B}", "Imperial Aramaic Lamedh"),
      k("arc-mem", "\u{1084C}", "Imperial Aramaic Mem"),
      k("arc-nun", "\u{1084D}", "Imperial Aramaic Nun"),
      k("arc-samekh", "\u{1084E}", "Imperial Aramaic Samekh"),
      k("arc-ayin", "\u{1084F}", "Imperial Aramaic Ayin"),
      k("arc-pe", "\u{10850}", "Imperial Aramaic Pe"),
      k("arc-sadhe", "\u{10851}", "Imperial Aramaic Sadhe"),
      k("arc-qoph", "\u{10852}", "Imperial Aramaic Qoph"),
      k("arc-resh", "\u{10853}", "Imperial Aramaic Resh"),
      k("arc-shin", "\u{10854}", "Imperial Aramaic Shin"),
      k("arc-taw", "\u{10855}", "Imperial Aramaic Taw"),
      k("arc-sect", "\u{10857}", "Imperial Aramaic section sign"),
      k("arc-1", "\u{10858}", "Imperial Aramaic number 1"),
      k("arc-2", "\u{10859}", "Imperial Aramaic number 2"),
      k("arc-3", "\u{1085A}", "Imperial Aramaic number 3"),
      k("arc-10", "\u{1085B}", "Imperial Aramaic number 10"),
      k("arc-20", "\u{1085C}", "Imperial Aramaic number 20"),
      k("arc-100", "\u{1085D}", "Imperial Aramaic number 100"),
      k("arc-1000", "\u{1085E}", "Imperial Aramaic number 1000"),
      k("arc-10000", "\u{1085F}", "Imperial Aramaic number 10000"),
    ],
  },
  {
    id: "semitic-translit",
    name: "Semitic Transliteration",
    builtIn: true,
    dir: "ltr",
    keys: [
      k("sem-alif", "\u02BE", "Modifier letter right half ring (alif/hamza)"),
      k("sem-ayin", "\u02BF", "Modifier letter left half ring (ayin)"),
      k("sem-am", "\u0101", "a macron"),
      k("sem-im", "\u012B", "i macron"),
      k("sem-um", "\u016B", "u macron"),
      k("sem-em", "\u0113", "e macron"),
      k("sem-om", "\u014D", "o macron"),
      k("sem-hd", "\u1E25", "h dot below"),
      k("sem-td", "\u1E6D", "t dot below"),
      k("sem-dd", "\u1E0D", "d dot below"),
      k("sem-sd", "\u1E63", "s dot below"),
      k("sem-zd", "\u1E93", "z dot below"),
      k("sem-dl", "\u1E0F", "d line below"),
      k("sem-tl", "\u1E6F", "t line below"),
      k("sem-gd", "\u0121", "g dot above"),
      k("sem-hb", "\u1E2B", "h breve below"),
      k("sem-sc", "\u0161", "s caron (shin)"),
      k("sem-sa", "\u015B", "s acute (sin)"),
      k("sem-schwa", "\u0259", "Schwa"),
    ],
  },
  {
    id: "editorial-punctuation",
    name: "Editorial & Punctuation",
    builtIn: true,
    keys: [
      k("ed-mdash", "\u2014", "Em dash"),
      k("ed-ndash", "\u2013", "En dash"),
      k("ed-hellip", "\u2026", "Horizontal ellipsis"),
      k("ed-lsquo", "\u2018", "Left single quotation mark"),
      k("ed-rsquo", "\u2019", "Right single quotation mark / apostrophe"),
      k("ed-ldquo", "\u201C", "Left double quotation mark"),
      k("ed-rdquo", "\u201D", "Right double quotation mark"),
      k("ed-lsaquo", "\u2039", "Single left angle quote"),
      k("ed-rsaquo", "\u203A", "Single right angle quote"),
      k("ed-laquo", "\u00AB", "Left guillemet"),
      k("ed-raquo", "\u00BB", "Right guillemet"),
      k("ed-middot", "\u00B7", "Middle dot (interpunct)"),
      k("ed-bullet", "\u2022", "Bullet"),
      k("ed-dagger", "\u2020", "Dagger"),
      k("ed-ddagger", "\u2021", "Double dagger"),
      k("ed-sect", "\u00A7", "Section sign"),
      k("ed-pilcrow", "\u00B6", "Pilcrow"),
      k("ed-deg", "\u00B0", "Degree sign"),
      k("ed-prime", "\u2032", "Prime"),
      k("ed-dprime", "\u2033", "Double prime"),
      k("ed-times", "\u00D7", "Multiplication sign"),
      k("ed-pm", "\u00B1", "Plus-minus sign"),
      k("ed-numero", "\u2116", "Numero sign"),
      k("ed-lceil", "\u2308", "Left ceiling"),
      k("ed-rceil", "\u2309", "Right ceiling"),
      k("ed-lfloor", "\u230A", "Left floor"),
      k("ed-rfloor", "\u230B", "Right floor"),
      k("ed-langle", "\u27E8", "Left angle bracket"),
      k("ed-rangle", "\u27E9", "Right angle bracket"),
      k("ed-half-l", "\u2E22", "Top left half bracket"),
      k("ed-half-r", "\u2E23", "Top right half bracket"),
      k("ed-rlm", "\u200F", "Right-to-Left Mark (RLM)"),
      k("ed-lrm", "\u200E", "Left-to-Right Mark (LRM)"),
      k("ed-fsi", "\u2068", "First Strong Isolate (FSI)"),
      k("ed-pdi", "\u2069", "Pop Directional Isolate (PDI)"),
    ],
  },
];

export function cloneBuiltInPalettes(): SpecialCharPalette[] {
  return BUILT_IN_CHAR_PALETTES.map((p) => ({
    ...p,
    keys: p.keys.map((key) => ({ ...key })),
  }));
}

export function getBuiltInPaletteById(id: string): SpecialCharPalette | null {
  const found = BUILT_IN_CHAR_PALETTES.find((p) => p.id === id);
  if (!found) return null;
  return {
    ...found,
    keys: found.keys.map((key) => ({ ...key })),
  };
}

export function formatCodepoints(str: string): string {
  const points: string[] = [];
  for (const ch of Array.from(str)) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined) {
      points.push(`U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
    }
  }
  return points.join(" ");
}

/**
 * Returns true if the string starts with a Unicode combining mark (Mn / Mc / Me)
 * so the keycap can display a dotted circle base (◌) for legibility.
 */
export function isCombiningGlyph(str: string): boolean {
  if (!str) return false;
  return /^\p{M}/u.test(str);
}

const INVISIBLE_CONTROL_LABELS: Record<string, string> = {
  "\u200E": "LRM",
  "\u200F": "RLM",
  "\u2066": "LRI",
  "\u2067": "RLI",
  "\u2068": "FSI",
  "\u2069": "PDI",
  "\u200C": "ZWNJ",
  "\u200D": "ZWJ",
};

export function formatKeycapGlyph(char: string): string {
  if (char in INVISIBLE_CONTROL_LABELS) {
    return INVISIBLE_CONTROL_LABELS[char];
  }
  return isCombiningGlyph(char) ? `\u25CC${char}` : char;
}

/**
 * Parses user input when adding a key to a palette.
 * Supports either:
 * - Hex Unicode codepoints like "U+017F", "0x204A", or space-separated sequences like "U+0061 U+0304"
 * - Direct literal character(s) or short string (e.g. "ſ", "æ", "⁊")
 */
export function parseSpecialCharInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const tokens = trimmed.split(/\s+/);
  const allCodepoints = tokens.every((tok) =>
    /^(?:U\+|u\+|0x|0X)[0-9a-fA-F]{1,6}$/.test(tok)
  );
  if (allCodepoints) {
    const chars: string[] = [];
    for (const tok of tokens) {
      const hex = tok.replace(/^(?:U\+|u\+|0x|0X)/, "");
      const cp = Number.parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) {
        return null;
      }
      chars.push(String.fromCodePoint(cp));
    }
    return chars.join("");
  }

  return trimmed;
}

export function createKeyId(prefix = "key"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function recordRecentChar(
  recent: SpecialCharKey[],
  entry: SpecialCharKey
): SpecialCharKey[] {
  const filtered = recent.filter((item) => item.char !== entry.char);
  return [entry, ...filtered].slice(0, MAX_RECENT_CHARS);
}

export function loadSpecialCharStore(): SpecialCharStore {
  const defaults: SpecialCharStore = {
    palettes: cloneBuiltInPalettes(),
    activePaletteId: BUILT_IN_CHAR_PALETTES[0].id,
    recentChars: [],
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SpecialCharStore>;
    if (!Array.isArray(parsed.palettes) || parsed.palettes.length === 0) {
      return defaults;
    }

    const sanitizedPalettes: SpecialCharPalette[] = parsed.palettes
      .filter(
        (p): p is SpecialCharPalette =>
          Boolean(p) &&
          typeof p.id === "string" &&
          typeof p.name === "string" &&
          Array.isArray(p.keys)
      )
      .map((p) => {
        const builtInRef = BUILT_IN_CHAR_PALETTES.find((b) => b.id === p.id);
        const dir: PaletteDirection =
          p.dir === "rtl" || p.dir === "ltr"
            ? p.dir
            : builtInRef?.dir ?? "ltr";
        return {
          id: p.id,
          name: p.name.trim() || "Untitled Set",
          builtIn: Boolean(p.builtIn),
          dir,
          keys: p.keys
            .filter(
              (item): item is SpecialCharKey =>
                Boolean(item) &&
                typeof item.char === "string" &&
                item.char.length > 0
            )
            .map((item, idx) => ({
              id:
                typeof item.id === "string" && item.id
                  ? item.id
                  : `${p.id}-${idx}`,
              char: item.char,
              name:
                typeof item.name === "string" && item.name.trim()
                  ? item.name.trim()
                  : formatCodepoints(item.char),
            })),
        };
      });

    if (sanitizedPalettes.length === 0) return defaults;

    // Merge any newly shipped built-in presets that aren't in older localStorage snapshots
    const existingIds = new Set(sanitizedPalettes.map((p) => p.id));
    for (const builtIn of BUILT_IN_CHAR_PALETTES) {
      if (!existingIds.has(builtIn.id)) {
        sanitizedPalettes.push({
          ...builtIn,
          keys: builtIn.keys.map((key) => ({ ...key })),
        });
      }
    }

    const activeId =
      typeof parsed.activePaletteId === "string" &&
      sanitizedPalettes.some((p) => p.id === parsed.activePaletteId)
        ? parsed.activePaletteId
        : sanitizedPalettes[0].id;

    const recentChars: SpecialCharKey[] = Array.isArray(parsed.recentChars)
      ? parsed.recentChars
          .filter(
            (item): item is SpecialCharKey =>
              Boolean(item) &&
              typeof item.char === "string" &&
              item.char.length > 0
          )
          .slice(0, MAX_RECENT_CHARS)
      : [];

    return {
      palettes: sanitizedPalettes,
      activePaletteId: activeId,
      recentChars,
    };
  } catch {
    return defaults;
  }
}

export function saveSpecialCharStore(store: SpecialCharStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export interface UnicodeBlockSpec {
  id: string;
  name: string;
  start: number;
  end: number;
  dir?: PaletteDirection;
}

export const UNICODE_BLOCKS: UnicodeBlockSpec[] = [
  { id: "latin-ext-a", name: "Latin Extended-A (U+0100–017F)", start: 0x0100, end: 0x017f },
  { id: "latin-ext-b", name: "Latin Extended-B (U+0180–024F)", start: 0x0180, end: 0x024f },
  { id: "latin-ext-add", name: "Latin Extended Additional (U+1E00–1EFF)", start: 0x1e00, end: 0x1eff },
  { id: "latin-ext-d", name: "Latin Extended-D / Medieval (U+A720–A7AF)", start: 0xa720, end: 0xa7af },
  { id: "combining-diacritics", name: "Combining Diacritical Marks (U+0300–036F)", start: 0x0300, end: 0x036f },
  { id: "greek-coptic", name: "Greek and Coptic (U+0370–03FF)", start: 0x0370, end: 0x03ff },
  { id: "greek-ext", name: "Greek Extended / Polytonic (U+1F00–1FFF)", start: 0x1f00, end: 0x1fff },
  { id: "cyrillic", name: "Cyrillic (U+0400–04FF)", start: 0x0400, end: 0x04ff },
  { id: "armenian", name: "Armenian (U+0531–058F)", start: 0x0531, end: 0x058f },
  { id: "hebrew", name: "Hebrew (U+0591–05F4)", start: 0x0591, end: 0x05f4, dir: "rtl" },
  { id: "arabic", name: "Arabic (U+060C–0670)", start: 0x060c, end: 0x0670, dir: "rtl" },
  { id: "syriac", name: "Syriac (U+0700–074F)", start: 0x0700, end: 0x074f, dir: "rtl" },
  { id: "georgian", name: "Georgian (U+10A0–10FF)", start: 0x10a0, end: 0x10ff },
  { id: "runic", name: "Runic (U+16A0–16F8)", start: 0x16a0, end: 0x16f8 },
  { id: "ogham", name: "Ogham (U+1680–169C)", start: 0x1680, end: 0x169c },
  { id: "coptic", name: "Coptic (U+2C80–2CFF)", start: 0x2c80, end: 0x2cff },
  { id: "gen-punct", name: "General Punctuation (U+2010–205E)", start: 0x2010, end: 0x205e },
  { id: "supp-punct", name: "Supplemental Punctuation (U+2E00–2E4F)", start: 0x2e00, end: 0x2e4f },
];

/**
 * Generates printable characters for a Unicode block (skipping control/unassigned/format chars).
 */
export function getBlockCharacters(block: UnicodeBlockSpec): SpecialCharKey[] {
  const keys: SpecialCharKey[] = [];
  for (let cp = block.start; cp <= block.end; cp++) {
    const ch = String.fromCodePoint(cp);
    // Skip unassigned (Cn), control (Cc), format (Cf), surrogate (Cs), private use (Co)
    if (/^[\p{Cn}\p{Cc}\p{Cf}\p{Cs}\p{Co}]$/u.test(ch)) {
      continue;
    }
    const hex = formatCodepoints(ch);
    keys.push({
      id: `${block.id}-${cp.toString(16)}`,
      char: ch,
      name: hex,
    });
  }
  return keys;
}

/**
 * Extracts unique characters from pasted sample text to quickly build a custom keyboard.
 */
export function extractCharsFromText(
  text: string,
  nonAsciiOnly: boolean
): SpecialCharKey[] {
  const seen = new Set<string>();
  const result: SpecialCharKey[] = [];
  for (const ch of Array.from(text)) {
    if (/\s/.test(ch)) continue;
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (nonAsciiOnly && cp < 0x80) continue;
    if (seen.has(ch)) continue;
    seen.add(ch);
    result.push({
      id: createKeyId("ext"),
      char: ch,
      name: formatCodepoints(ch),
    });
  }
  return result;
}

function extractKeyFromJsonItem(rawKey: unknown): SpecialCharKey | null {
  if (typeof rawKey === "string" && rawKey.length > 0) {
    return {
      id: createKeyId("imp"),
      char: rawKey,
      name: formatCodepoints(rawKey),
    };
  }
  if (!rawKey || typeof rawKey !== "object") return null;
  const ko = rawKey as Record<string, unknown>;
  // Supports TeiPress ({ char, name }) and eScriptorium / keyboardBuilder4eScriptorium ({ value, label, character, text })
  const charVal =
    typeof ko.char === "string" && ko.char.length > 0
      ? ko.char
      : typeof ko.value === "string" && ko.value.length > 0
        ? ko.value
        : typeof ko.character === "string" && ko.character.length > 0
          ? ko.character
          : typeof ko.text === "string" && ko.text.length > 0
            ? ko.text
            : typeof ko.label === "string" && ko.label.length > 0
              ? ko.label
              : null;

  if (!charVal) return null;

  const labelVal =
    typeof ko.name === "string" && ko.name.trim()
      ? ko.name.trim()
      : typeof ko.description === "string" && ko.description.trim()
        ? ko.description.trim()
        : typeof ko.label === "string" &&
            ko.label.trim() &&
            ko.label.trim() !== charVal
          ? ko.label.trim()
          : formatCodepoints(charVal);

  return {
    id: createKeyId("imp"),
    char: charVal,
    name: labelVal,
  };
}

export interface ExportedKeyboardKey {
  row: number;
  col: number;
  label: string;
  value: string;
  char: string;
  name: string;
  binding: string;
}

export interface ExportedKeyboardLayout {
  name: string;
  dir: PaletteDirection;
  rows: number;
  columns: number;
  keys: ExportedKeyboardKey[];
}

/**
 * Serializes a single character palette into a JSON layout compatible with both
 * TeiPress and eScriptorium / keyboardBuilder4eScriptorium.
 */
export function buildCompatibleKeyboardExport(
  palette: SpecialCharPalette,
  maxColumns = 10
): ExportedKeyboardLayout {
  const columns = Math.max(1, Math.min(maxColumns, palette.keys.length || 1));
  const rows = Math.max(1, Math.ceil(palette.keys.length / columns));
  const keys: ExportedKeyboardKey[] = palette.keys.map((key, idx) => ({
    row: Math.floor(idx / columns),
    col: idx % columns,
    label: formatKeycapGlyph(key.char),
    value: key.char,
    char: key.char,
    name: key.name,
    binding: "",
  }));

  return {
    name: palette.name,
    dir: palette.dir ?? "ltr",
    rows,
    columns,
    keys,
  };
}

/**
 * Serializes a single palette as eScriptorium + TeiPress compatible JSON text.
 */
export function serializePaletteToJson(palette: SpecialCharPalette): string {
  return JSON.stringify(buildCompatibleKeyboardExport(palette), null, 2);
}

/**
 * Serializes all custom palettes into a portable bundle where every palette
 * entry is also eScriptorium-compatible.
 */
export function serializeCustomPalettesBundleToJson(
  palettes: SpecialCharPalette[]
): string {
  return JSON.stringify(
    {
      format: "teipress-escriptorium-keyboards",
      version: 1,
      palettes: palettes.map((p) => buildCompatibleKeyboardExport(p)),
    },
    null,
    2
  );
}

export function parseImportedPalettesJson(rawJson: string): SpecialCharPalette[] {
  const parsed = JSON.parse(rawJson) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        "palettes" in parsed &&
        Array.isArray((parsed as { palettes: unknown }).palettes)
      ? (parsed as { palettes: unknown[] }).palettes
      : parsed &&
          typeof parsed === "object" &&
          ("keys" in parsed || "rows" in parsed || "layout" in parsed)
        ? [parsed]
        : null;

  if (!list || list.length === 0) {
    throw new Error(
      "Invalid keyboard JSON. Expected a TeiPress or eScriptorium keyboard layout JSON."
    );
  }

  const imported: SpecialCharPalette[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name =
      typeof obj.name === "string" && obj.name.trim()
        ? obj.name.trim()
        : typeof obj.title === "string" && obj.title.trim()
          ? obj.title.trim()
          : "Imported Character Set";

    const rawEntries: unknown[] = [];
    if (Array.isArray(obj.keys)) {
      // Sort eScriptorium coordinate-based keys (row, col) if present
      const sorted = [...obj.keys].sort((a, b) => {
        const ao = a && typeof a === "object" ? (a as Record<string, unknown>) : null;
        const bo = b && typeof b === "object" ? (b as Record<string, unknown>) : null;
        const ar = typeof ao?.row === "number" ? ao.row : 0;
        const br = typeof bo?.row === "number" ? bo.row : 0;
        if (ar !== br) return ar - br;
        const ac = typeof ao?.col === "number" ? ao.col : 0;
        const bc = typeof bo?.col === "number" ? bo.col : 0;
        return ac - bc;
      });
      rawEntries.push(...sorted);
    } else if (Array.isArray(obj.rows)) {
      for (const row of obj.rows) {
        if (Array.isArray(row)) rawEntries.push(...row);
        else rawEntries.push(row);
      }
    } else if (Array.isArray(obj.layout)) {
      for (const row of obj.layout) {
        if (Array.isArray(row)) rawEntries.push(...row);
        else rawEntries.push(row);
      }
    }

    const keys: SpecialCharKey[] = [];
    const seenChars = new Set<string>();
    for (const rawKey of rawEntries) {
      const extracted = extractKeyFromJsonItem(rawKey);
      if (extracted && !seenChars.has(extracted.char)) {
        seenChars.add(extracted.char);
        keys.push(extracted);
      }
    }

    if (keys.length > 0) {
      const dir: PaletteDirection = obj.dir === "rtl" ? "rtl" : "ltr";
      imported.push({
        id: createKeyId("custom-set"),
        name,
        builtIn: false,
        dir,
        keys,
      });
    }
  }

  if (imported.length === 0) {
    throw new Error("No valid character keys found in the imported JSON file.");
  }

  return imported;
}
