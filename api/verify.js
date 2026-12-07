export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};

// Pembersih teks rekursif agar tidak ada simbol markdown (*, #, `, dll) yang bocor ke tampilan awam
function sanitizeText(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/[`#_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clampScore(val, fallback = 50) {
  const num = Number(val);
  if (Number.isNaN(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

// Mengekstrak jawaban akhir dengan mengabaikan bagian internal thinking (part.thought === true)
function extractFinalText(candidate) {
  const parts = candidate?.content?.parts || [];
  const answerParts = parts.filter((p) => !p.thought && typeof p.text === 'string');
  if (answerParts.length > 0) {
    return answerParts.map((p) => p.text).join('\n').trim();
  }
  // Cadangan terakhir jika struktur respons tidak memisahkan field thought
  return parts
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();
}

// Mengekstrak tautan sumber asli dari Google Search Grounding
function extractGroundingSources(candidate) {
  const chunks = candidate?.groundingMetadata?.groundingChunks || [];
  const seen = new Set();
  const sources = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: sanitizeText(title || uri),
        url: uri,
      });
    }
  }
  return sources.slice(0, 6);
}

// Parser JSON tangguh
function parseStrictJson(rawText) {
  const cleaned = rawText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  const jsonCandidate = cleaned.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(jsonCandidate);
  } catch {
    // Bersihkan koma berlebih (trailing comma) sebelum mencoba ulang
    const fixedCommas = jsonCandidate.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(fixedCommas);
    } catch {
      return null;
    }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Metode tidak diizinkan (gunakan POST).' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      success: false,
      error: 'GEMINI_API_KEY belum terpasang di Environment Variables Vercel. Simpan lalu lakukan Redeploy.',
    });
  }

  try {
    const { prompt, imageBase64, mimeType, mode, enableSearch = true } = req.body || {};

    if (!prompt?.trim() && !imageBase64) {
      return res.status(400).json({
        success: false,
        error: 'Masukkan teks klaim atau unggah gambar terlebih dahulu.',
      });
    }

    const todayIndo = new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

    const systemInstruction = `Kamu adalah VerifAI, analis forensik digital senior, detektor konten AI, dan pemeriksa fakta (fact-checker) independen di Indonesia.
Tanggal hari ini adalah: ${todayIndo}.

TUGAS UTAMA:
Analisis teks dan/atau gambar dari pengguna dengan ketelitian tinggi. Gunakan pencarian web (jika tersedia) untuk memverifikasi nama instansi, program pemerintah, jadwal/tanggal, kutipan tokoh, serta fakta berita terbaru.

ATURAN KETAT (WAJIB DIPATUHI):
1. Gunakan bahasa Indonesia baku yang jernih, objektif, dan mudah dipahami masyarakat awam.
2. DILARANG KERAS menulis simbol markdown seperti **, *, #, backtick, atau format kode di dalam nilai teks JSON.
3. JANGAN pernah menggunakan angka tebakan standar (seperti 50 atau 75). Hitung persentase secara realistis:
   - Jika terbukti hoaks, penipuan, catut instansi (contoh: SIM gratis, bansos palsu, link phishing): verdict = "HOAKS / PENIPUAN", credibilityScore = 0-20, riskLevel = "Tinggi" atau "Kritis".
   - Jika konten gambar/teks sangat kuat ciri generatif AI (artefak jari/teks rusak, tekstur terlalu mulus, pencahayaan tak wajar, gaya bahasa pola AI): verdict = "TERINDIKASI AI", aiProbability = 70-98.
   - Jika fakta cocok dengan sumber resmi/media kredibel dan visual wajar: verdict = "TERVERIFIKASI ASLI", credibilityScore = 80-98, aiProbability = 0-20, riskLevel = "Rendah".
   - Jika ada pencampuran fakta lama dengan narasi baru atau judul clickbait: verdict = "MANIPULASI / MENYESATKAN", credibilityScore = 25-50, riskLevel = "Sedang" atau "Tinggi".
   - Jika bukti publik belum cukup: verdict = "PERLU VERIFIKASI LANJUT", confidenceScore = 40-65.
4. Kembalikan HANYA SATU objek JSON valid (tanpa teks pembuka maupun penutup) dengan struktur persis berikut:
{
  "verdict": "TERVERIFIKASI ASLI | TERINDIKASI AI | HOAKS / PENIPUAN | MANIPULASI / MENYESATKAN | PERLU VERIFIKASI LANJUT",
  "category": "Jenis konten, misal: Poster Promo / Layanan Publik, Berita / Artikel, Pesan Berantai, Foto / Visual, atau Dokumen / Data",
  "riskLevel": "Rendah | Sedang | Tinggi | Kritis",
  "credibilityScore": 0,
  "aiProbability": 0,
  "confidenceScore": 0,
  "summary": "Ringkasan eksekutif 2 sampai 3 kalimat yang lugas, langsung ke inti, dan menyebutkan alasan utamanya.",
  "extractedClaims": [
    {
      "claim": "Klaim spesifik yang tertulis di teks atau terbaca di dalam gambar",
      "status": "BENAR | SALAH | MENYESATKAN | BELUM TERKONFIRMASI",
      "explanation": "Penjelasan fakta singkat dan jelas mengapa klaim tersebut benar atau salah"
    }
  ],
  "forensicBreakdown": [
    {
      "aspect": "Verifikasi Fakta & Instansi",
      "status": "Aman | Waspada | Bahaya",
      "detail": "Hasil pengecekan silang terhadap informasi resmi, tanggal, atau fakta publik."
    },
    {
      "aspect": "Forensik Visual & Deteksi AI",
      "status": "Aman | Waspada | Bahaya",
      "detail": "Analisis keaslian visual (tipografi, logo, pencahayaan, artefak AI) atau pola penulisan teks."
    },
    {
      "aspect": "Indikator Penipuan & Manipulasi",
      "status": "Aman | Waspada | Bahaya",
      "detail": "Deteksi teknik rekayasa sosial seperti batas waktu mendesak, iming-iming gratis tidak masuk akal, atau permintaan data pribadi."
    }
  ],
  "recommendations": [
    "Langkah konkret 1 yang harus dilakukan pengguna",
    "Langkah konkret 2",
    "Langkah konkret 3"
  ]
}`;

    const userText = `[MODE]: ${mode || 'Pemeriksaan Menyeluruh'}\n[INPUT PENGGUNA]: ${
      prompt?.trim() || 'Tolong periksa seluruh teks, klaim, logo, tanggal, dan keaslian visual pada gambar ini secara detail.'
    }`;

    const parts = [{ text: userText }];
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: mimeType || 'image/jpeg',
          data: imageBase64,
        },
      });
    }

    // 1. Daftar kandidat model prioritas
    const defaultCandidates = [
      'gemini-2.5-flash',
      'gemini-3.0-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
    ];

    let modelList = [...defaultCandidates];

    // 2. Auto-Discovery: cek model aktif yang benar-benar tersedia untuk API Key ini
    try {
      const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      if (listRes.ok) {
        const listData = await listRes.json();
        const blockedKeywords = [
          'embedding',
          'aqa',
          'tts',
          'imagen',
          'veo',
          'audio',
          'robotics',
          'computer-use',
          'learnlm',
          'gemma',
          'lite',
        ];

        const discovered = (listData.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m) => m.name.replace(/^models\//, ''))
          .filter((name) => name.startsWith('gemini-'))
          .filter((name) => !blockedKeywords.some((kw) => name.toLowerCase().includes(kw)))
          .sort((a, b) => {
            // Prioritaskan model non-preview/exp dari versi tertinggi
            const score = (n) => {
              let s = 0;
              if (n.includes('3.')) s += 40;
              else if (n.includes('2.5')) s += 30;
              else if (n.includes('2.0')) s += 20;
              if (n.includes('flash')) s += 10;
              if (n.includes('pro')) s += 8;
              if (!n.includes('preview') && !n.includes('exp')) s += 5;
              return s;
            };
            return score(b) - score(a);
          });

        if (discovered.length > 0) {
          modelList = Array.from(new Set([...discovered, ...defaultCandidates]));
        }
      }
    } catch {
      // Lanjut dengan defaultCandidates
    }

    let finalCandidate = null;
    let rawAnswer = '';
    let usedModel = '';
    let groundingActive = false;
    const errorLogs = [];

    // 3. Eksekusi berantai dengan dukungan Google Search Grounding + Fallback otomatis
    for (const modelName of modelList.slice(0, 6)) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

      // Skenario A: Google Search Grounding aktif (paling akurat untuk cek fakta)
      // Skenario B: JSON Mode murni tanpa search (jika model menolak kombinasi tool)
      const strategies = enableSearch
        ? [
            {
              useSearch: true,
              body: {
                system_instruction: { parts: [{ text: systemInstruction }] },
                contents: [{ role: 'user', parts }],
                tools: [{ google_search: {} }],
                generationConfig: { temperature: 0.1 },
              },
            },
            {
              useSearch: false,
              body: {
                system_instruction: { parts: [{ text: systemInstruction }] },
                contents: [{ role: 'user', parts }],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: 'application/json',
                },
              },
            },
          ]
        : [
            {
              useSearch: false,
              body: {
                system_instruction: { parts: [{ text: systemInstruction }] },
                contents: [{ role: 'user', parts }],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: 'application/json',
                },
              },
            },
          ];

      for (const strategy of strategies) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(strategy.body),
          });

          const data = await response.json();

          if (response.ok && data.candidates?.[0]) {
            const extracted = extractFinalText(data.candidates[0]);
            const parsedCheck = parseStrictJson(extracted);

            if (parsedCheck) {
              finalCandidate = data.candidates[0];
              rawAnswer = extracted;
              usedModel = modelName;
              groundingActive = strategy.useSearch;
              break;
            } else {
              errorLogs.push(`[${modelName}]: Format JSON tidak utuh`);
            }
          } else {
            errorLogs.push(`[${modelName}]: ${data.error?.message || `HTTP ${response.status}`}`);
            // Jika 404/model tidak ditemukan, langsung lompat ke model berikutnya
            if (response.status === 404) break;
          }
        } catch (err) {
          errorLogs.push(`[${modelName}]: ${err.message}`);
        }
      }

      if (finalCandidate) break;
    }

    if (!finalCandidate) {
      throw new Error(
        `Gagal mendapatkan analisis valid dari server AI. Rincian: ${errorLogs.slice(0, 2).join(' | ')}`
      );
    }

    const parsed = parseStrictJson(rawAnswer);
    const sources = extractGroundingSources(finalCandidate);

    // 4. Normalisasi & validasi akhir agar data 100% bersih dan sinkron
    const validVerdicts = [
      'TERVERIFIKASI ASLI',
      'TERINDIKASI AI',
      'HOAKS / PENIPUAN',
      'MANIPULASI / MENYESATKAN',
      'PERLU VERIFIKASI LANJUT',
    ];

    let verdict = sanitizeText(parsed.verdict || '').toUpperCase();
    if (!validVerdicts.includes(verdict)) {
      if (verdict.includes('HOAKS') || verdict.includes('PALSU') || verdict.includes('TIPU')) {
        verdict = 'HOAKS / PENIPUAN';
      } else if (verdict.includes('AI')) {
        verdict = 'TERINDIKASI AI';
      } else if (verdict.includes('MANIPULASI') || verdict.includes('SESAT')) {
        verdict = 'MANIPULASI / MENYESATKAN';
      } else if (verdict.includes('ASLI') || verdict.includes('FAKTA') || verdict.includes('VALID')) {
        verdict = 'TERVERIFIKASI ASLI';
      } else {
        verdict = 'PERLU VERIFIKASI LANJUT';
      }
    }

    const credibilityScore = clampScore(parsed.credibilityScore, 50);
    const aiProbability = clampScore(parsed.aiProbability, 20);
    const confidenceScore = clampScore(parsed.confidenceScore, 80);

    const extractedClaims = Array.isArray(parsed.extractedClaims)
      ? parsed.extractedClaims
          .map((c) => ({
            claim: sanitizeText(c?.claim || ''),
            status: sanitizeText(c?.status || 'BELUM TERKONFIRMASI').toUpperCase(),
            explanation: sanitizeText(c?.explanation || ''),
          }))
          .filter((c) => c.claim)
      : [];

    const forensicBreakdown = Array.isArray(parsed.forensicBreakdown)
      ? parsed.forensicBreakdown
          .map((f) => ({
            aspect: sanitizeText(f?.aspect || 'Aspek Pemeriksaan'),
            status: sanitizeText(f?.status || 'Waspada'),
            detail: sanitizeText(f?.detail || ''),
          }))
          .filter((f) => f.detail)
      : [];

    const recommendations = Array.isArray(parsed.recommendations)
      ? parsed.recommendations.map((r) => sanitizeText(r)).filter(Boolean)
      : ['Periksa kembali kebenaran informasi melalui kanal resmi instansi terkait sebelum menyebarkannya.'];

    return res.status(200).json({
      success: true,
      meta: {
        modelUsed: usedModel,
        groundingActive,
        checkedAt: new Date().toISOString(),
      },
      result: {
        verdict,
        category: sanitizeText(parsed.category || 'Konten Digital'),
        riskLevel: sanitizeText(parsed.riskLevel || 'Sedang'),
        credibilityScore,
        aiProbability,
        confidenceScore,
        summary: sanitizeText(parsed.summary || 'Analisis selesai dilakukan.'),
        extractedClaims,
        forensicBreakdown,
        recommendations,
        sources,
      },
    });
  } catch (error) {
    console.error('Error Backend VerifAI v2:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Terjadi gangguan pada server VerifAI.',
    });
  }
}