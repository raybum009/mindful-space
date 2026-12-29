function normalize(text) {
  return String(text).toLocaleLowerCase('id')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const responseGroups = [
  {
    key: 'crisis',
    words: [
      'bunuh diri', 'mengakhiri hidup', 'akhiri hidup', 'tidak ingin hidup',
      'tidak mau hidup', 'lebih baik mati', 'ingin mati', 'mau mati',
      'menyakiti diri', 'melukai diri', 'self harm', 'menyakiti orang',
      'melukai orang', 'membunuh orang', 'menyakiti seseorang'
    ],
    reply: 'Terima kasih sudah memberitahuku. Keselamatanmu penting. Jika kamu mungkin akan menyakiti diri sendiri atau orang lain dalam waktu dekat, segera hubungi layanan darurat setempat atau minta orang tepercaya menemanimu sekarang. Kamu juga bisa menghubungi tenaga kesehatan mental profesional. Aku bukan layanan darurat dan tidak dapat menggantikan bantuan langsung.'
  },
  {
    key: 'sad',
    words: ['sedih', 'kecewa', 'berduka', 'menangis', 'patah hati', 'tidak bahagia', 'putus asa'],
    reply: 'Aku turut prihatin mendengarnya. Jika kamu nyaman, boleh ceritakan apa yang sedang membuatmu merasa sedih?'
  },
  {
    key: 'happy',
    words: ['bahagia', 'senang', 'gembira', 'bersyukur', 'lega', 'semangat', 'berhasil'],
    reply: 'Senang mendengar ada hal yang membuatmu bahagia. Kalau kamu mau, ceritakan apa yang terasa menyenangkan hari ini.'
  },
  {
    key: 'stress',
    words: ['stres', 'stress', 'terbebani', 'kewalahan', 'burnout', 'tekanan', 'lelah sekali'],
    reply: 'Sepertinya kamu sedang menghadapi banyak tekanan. Jika memungkinkan, beri dirimu jeda sejenak. Apa yang paling membuatmu merasa terbebani?'
  },
  {
    key: 'anxiety',
    words: ['cemas', 'kecemasan', 'khawatir', 'takut', 'panik', 'gelisah', 'overthinking', 'waswas'],
    reply: 'Rasa cemas bisa terasa berat. Jika kamu nyaman, coba ambil napas perlahan. Apa yang paling mengkhawatirkanmu saat ini?'
  },
  {
    key: 'lonely',
    words: ['kesepian', 'sendirian', 'merasa sendiri', 'tidak punya teman', 'tidak ada yang peduli', 'ditinggalkan'],
    reply: 'Merasa kesepian memang tidak mudah. Terima kasih sudah mau bercerita di sini. Apakah ada sesuatu yang akhir-akhir ini membuatmu merasa sendiri?'
  },
  {
    key: 'angry',
    words: ['marah', 'kesal', 'jengkel', 'frustrasi', 'frustasi', 'sebal', 'geram'],
    reply: 'Kedengarannya ada hal yang membuatmu kesal. Perasaanmu boleh hadir di sini. Jika kamu nyaman, apa yang terjadi?'
  },
  {
    key: 'thanks',
    words: ['terima kasih', 'makasih', 'terimakasih', 'thanks', 'matur nuwun'],
    reply: 'Sama-sama! Aku senang bisa menemanimu. Jangan lupa untuk selalu memperhatikan dirimu sendiri.'
  },
  {
    key: 'goodbye',
    words: ['sampai jumpa', 'dadah', 'selamat tinggal', 'aku pergi dulu', 'sampai nanti', 'bye'],
    reply: 'Sampai jumpa. Terima kasih sudah meluangkan waktu untuk dirimu hari ini. Jaga dirimu, ya.'
  },
  {
    key: 'greeting',
    words: ['halo', 'hai', 'hello', 'selamat pagi', 'selamat siang', 'selamat sore', 'selamat malam', 'hei', 'apa kabar'],
    reply: 'Halo! Selamat datang di Mindful Space. Bagaimana perasaanmu hari ini?'
  }
];

export function getMindyReply(text) {
  const normalized = ` ${normalize(text)} `;
  const matched = responseGroups.find((group) =>
    group.words.some((word) => normalized.includes(` ${normalize(word)} `))
  );
  return matched?.reply || 'Terima kasih sudah berbagi cerita. Bisa ceritakan sedikit lebih banyak agar aku bisa memahami situasimu?';
}

export function getMindySafetyReply(text) {
  const normalized = ` ${normalize(text)} `;
  const crisis = responseGroups.find((group) => group.key === 'crisis');
  const matched = crisis.words.some((word) =>
    normalized.includes(` ${normalize(word)} `)
  );
  return matched ? crisis.reply : null;
}
