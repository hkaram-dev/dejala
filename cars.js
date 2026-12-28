'use strict';
/* Outlines by body type (our own drawings, not manufacturer artwork) and the models that use them.
   No match = the standard outline. To add a model, add it to a list below. */
const sideShape = (body, glass, w1, w2, r, sill) => {
  const R = r + 4, arch = w => `H${w + R}A${R} ${R} 0 0 0 ${w - R} ${sill}`;
  return `<path d="${body}V${sill}${arch(w2)}${arch(w1)}H${body.match(/^M(\d+)/)[1]}Z"/><path d="${glass}"/><circle cx="${w1}" cy="${sill + 2}" r="${r}"/><circle cx="${w2}" cy="${sill + 2}" r="${r}"/>`;
};
const frontShape = (w, h, roof) => {
  const l = 100 - w / 2, r = 100 + w / 2, top = 134 - h, belt = Math.round(top + h * .4), a = 100 - roof / 2, b = 100 + roof / 2, p = Math.round(belt + (134 - belt) * .5);
  return `<path d="M${l} 134V${belt + 16}Q${l + 1} ${belt + 3} ${l + 9} ${belt}L${a} ${top + 7}Q100 ${top - 3} ${b} ${top + 7}L${r - 9} ${belt}Q${r - 1} ${belt + 3} ${r} ${belt + 16}V134H${r - 20}V123H${l + 20}V134ZM${l + 9} ${belt}Q100 ${belt - 7} ${r - 9} ${belt}M${l + 8} ${belt + 17}H${l + 28}M${r - 28} ${belt + 17}H${r - 8}M80 ${p}H120V${p + 10}H80Z"/>`;
};
const BODIES = {
  city: { fr:'Petite citadine', en:'Small city car', front:frontShape(122, 112, 74), side:sideShape('M12 106V88Q14 72 44 66L72 44Q80 40 100 40H142Q164 41 176 62L188 78', 'M60 65L79 49Q84 46 98 46H140Q156 47 165 64ZM112 46V65', 44, 158, 15, 106) },
  hatch: { fr:'Citadine ou compacte', en:'Hatchback', front:frontShape(142, 112, 84), side:sideShape('M8 106V88Q11 75 48 70L80 50Q88 46 108 46H146Q162 48 178 66L190 72L192 88', 'M66 69L87 55Q92 52 106 52H144Q156 53 166 68ZM116 52V69', 45, 153, 14, 106) },
  suv: { fr:'SUV', en:'SUV', front:frontShape(140, 122, 90), side:sideShape('M8 102V80Q10 68 50 63L76 42Q84 38 104 38H156Q168 39 180 60L190 66L192 84', 'M65 62L83 47Q88 44 102 44H153Q163 45 171 61ZM112 44V62M148 44V61', 44, 152, 16, 102) },
  estate: { fr:'Break', en:'Estate', front:frontShape(142, 110, 84), side:sideShape('M8 106V92Q11 80 54 75L84 55Q92 51 112 51H166Q174 52 186 72L192 78', 'M70 74L91 60Q96 57 110 57H163Q169 58 177 72ZM117 57V74M150 57V73', 42, 150, 13, 106) },
  sedan: { fr:'Berline', en:'Saloon', front:frontShape(142, 108, 82), side:sideShape('M8 106V92Q11 80 52 76L82 56Q92 51 112 51Q136 51 160 70L186 74Q192 78 192 90', 'M69 75L90 61Q96 57 112 57Q132 57 150 73ZM113 57V74', 41, 151, 13, 106) },
  mpv: { fr:'Ludospace ou minibus', en:'MPV or minibus', front:frontShape(126, 122, 92), side:sideShape('M8 104V80Q10 68 38 62L64 38Q70 34 86 34H176Q188 35 189 48L192 80', 'M54 62L71 45Q75 41 86 41H174Q181 42 182 61ZM94 41V62M140 41V61', 44, 152, 15, 104) },
  van: { fr:'Utilitaire', en:'Large van', front:frontShape(106, 126, 90), side:sideShape('M8 106V78Q10 64 30 58L52 28Q57 22 68 22H182Q191 22 192 32', 'M42 60L59 36H82V60ZM92 22V106M134 34V106', 38, 150, 14, 106) }
};
// Checked in this order: "C3 Aircross" must be found before "C3".
const MODELS = [
  ['estate', 'sw|break|estate|touring|avant|sportstourer|sports tourer|jogger|logan mcv'],
  ['suv', 'captur|2008|3008|5008|duster|bigster|aircross|arkana|austral|symbioz|scenic|rafale|espace|koleos|kadjar|renault 4|r4|t-?roc|t-?cross|taigo|tiguan|id\\.?4|puma|kuga|mokka|crossland|frontera|grandland|juke|qashqai|ariya|kona|tucson|bayon|stonic|sportage|niro|ev3|yaris cross|c-?hr|rav ?4|kamiq|karoq|kodiaq|enyaq|elroq|arona|ateca|formentor|avenger|renegade|compass|500 ?x|fiat 600|junior|model y|zs|hs|x1|x3|q2|q3|q5|gla|xc40|ex30|countryman|ds ?7|cx-?30|cx-?5|vitara'],
  ['mpv', 'berlingo|rifter|kangoo|combo|doblo|express|caddy|touran|zafira|picasso|spacetourer|space tourer|trafic|traveller|expert|jumpy|scudo|vivaro|proace|transit custom|transit connect|tourneo|vito|classe v|transporter|multivan|id\\.? buzz|500 ?l'],
  ['van', 'master|boxer|jumper|ducato|movano|transit|sprinter|crafter|daily|20 ?m3|12 ?m3'],
  ['city', 'twingo|108|107|c1|aygo|500[ce]?|panda|i10|inster|picanto|spring|smart|volkswagen up|vw up|leapmotor t03|t03'],
  ['sedan', 'model 3|508|408|c5|talisman|logan|passat|octavia|superb|a4|a5|a6|serie 3|classe c|classe e|cla|ds ?9|bmw i4|prius|camry'],
  ['hatch', 'clio|208|sandero|c3|c4|renault 5|r5|zoe|308|megane|polo|golf|id\\.?3|yaris|corolla|auris|corsa|astra|fiesta|focus|ibiza|leon|born|fabia|scala|i20|i30|rio|ceed|ev4|micra|leaf|mazda ?[23]|swift|jazz|civic|mg ?[34]|a1|a3|serie 1|classe a|mini|cooper|ds ?[34]|ypsilon|tipo|dolphin']
].map(([b, r]) => [b, new RegExp(`(^|[^a-z0-9])(${r})(?![a-z0-9])`)]);
const guessBody = s => { const x = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return MODELS.find(m => m[1].test(x))?.[0] || ''; };
const SUGGEST = ['Renault Clio', 'Peugeot 208', 'Dacia Sandero', 'Citroën C3', 'Peugeot 2008', 'Renault Captur', 'Dacia Duster', 'Renault 5', 'Peugeot 308', 'Peugeot 308 SW', 'Peugeot 3008', 'Peugeot 5008', 'Citroën C3 Aircross', 'Citroën C4', 'Citroën C5 Aircross', 'Renault Mégane', 'Renault Symbioz', 'Renault Austral', 'Renault Arkana', 'Renault Twingo', 'Dacia Jogger', 'Dacia Spring', 'Toyota Yaris', 'Toyota Yaris Cross', 'Toyota C-HR', 'Volkswagen Polo', 'Volkswagen Golf', 'Volkswagen T-Roc', 'Volkswagen Tiguan', 'Fiat 500', 'Fiat Panda', 'Opel Corsa', 'Opel Mokka', 'Ford Puma', 'Hyundai i10', 'Hyundai i20', 'Hyundai Tucson', 'Kia Picanto', 'Nissan Juke', 'Nissan Qashqai', 'Mini Cooper', 'Jeep Avenger', 'MG4', 'MG ZS', 'Tesla Model 3', 'Tesla Model Y', 'Citroën Berlingo', 'Peugeot Rifter', 'Renault Kangoo', 'Renault Trafic', 'Renault Master', 'Peugeot Boxer', 'Citroën Jumper', 'Fiat Ducato'];
