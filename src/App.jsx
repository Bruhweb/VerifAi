import { useState, useRef, useEffect } from 'react';
import { Analytics } from '@vercel/analytics/react';
import {
  ShieldCheck,
  ShieldAlert,
  UploadCloud,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Image as ImageIcon,
  FileText,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  Cpu,
  Globe,
  ExternalLink,
  Search,
  History,
  Download,
  Eye,
  ChevronRight,
} from 'lucide-react';

const HISTORY_KEY = 'verifai_history_v2';

export default function App() {
  const [activeTab, setActiveTab] = useState('semua');
  const [textInput, setTextInput] = useState('');
  const [file, setFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [enableSearch, setEnableSearch] = useState(true);

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [meta, setMeta] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const fileInputRef = useRef(null);
  const resultRef = useRef(null);

  const sampleCases = [
    {
      label: 'Hoaks Kesehatan',
      text: 'URGENT!! Diteruskan berkali-kali: Minum rebusan daun pepaya dicampur garam murni diklaim resmi oleh WHO mampu menyembuhkan segala jenis virus dalam 3 jam tanpa perlu ke dokter. Sebarkan sekarang!',
    },
    {
      label: 'Penipuan Program Gratis',
      text: 'PENGUMUMAN RESMI: Pembuatan SIM A dan SIM C online gratis seumur hidup periode tahun ini. Daftar segera lewat link bit.ly/sim-gratis-resmi sebelum kuota ditutup hari ini.',
    },
    {
      label: 'Cek Keaslian Poster / Foto',
      text: 'Periksa keaslian visual gambar ini, cek apakah ada tanda rekayasa AI, serta verifikasi kebenaran informasi dan nama instansi yang tercantum di dalamnya.',
    },
  ];

  // Muat riwayat pemeriksaan dari localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved));
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }, []);

  // Fitur Paste Gambar Langsung (Cmd+V / Ctrl+V)
  useEffect(() => {
    const handlePaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            await loadAndCompressImage(blob, `Screenshot-${Date.now()}.png`);
            if (activeTab === 'teks') setActiveTab('semua');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [activeTab]);

  // Animasi status tahapan analisis saat loading
  useEffect(() => {
    if (!loading) {
      setLoadingStep('');
      return;
    }
    const steps = [
      'Membaca struktur teks dan detail visual media...',
      enableSearch
        ? 'Mencocokkan klaim dengan sumber berita & instansi via Google Search...'
        : 'Menganalisis konsistensi klaim dan logika informasi...',
      'Mendeteksi pola rekayasa AI dan indikator manipulasi...',
      'Menyusun skor validitas dan laporan forensik terstruktur...',
    ];
    let idx = 0;
    setLoadingStep(steps[0]);
    const interval = setInterval(() => {
      idx = (idx + 1) % steps.length;
      setLoadingStep(steps[idx]);
    }, 2400);
    return () => clearInterval(interval);
  }, [loading, enableSearch]);

  const loadAndCompressImage = (selectedFile, customName) => {
    return new Promise((resolve) => {
      setErrorMsg('');
      const reader = new FileReader();
      reader.readAsDataURL(selectedFile);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_DIM = 1400;
          let { width, height } = img;
          if (width > MAX_DIM || height > MAX_DIM) {
            const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          const sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);

          setFile({
            name: customName || selectedFile.name,
            base64: dataUrl.split(',')[1],
            mimeType: 'image/jpeg',
            sizeKB,
            dimensions: `${width}x${height}px`,
          });
          setImagePreview(dataUrl);
          resolve();
        };
        img.onerror = () => {
          setErrorMsg('Gagal memproses gambar. Pastikan format berupa JPG, PNG, atau WEBP.');
          resolve();
        };
      };
    });
  };

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (selected) await loadAndCompressImage(selected);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && dropped.type.startsWith('image/')) {
      await loadAndCompressImage(dropped);
    }
  };

  const clearImage = () => {
    setFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleReset = () => {
    setTextInput('');
    clearImage();
    setAnalysis(null);
    setMeta(null);
    setErrorMsg('');
  };

  const saveToHistory = (newResult, newMeta, snippet) => {
    const entry = {
      id: Date.now(),
      snippet: snippet || 'Pemeriksaan Gambar',
      verdict: newResult.verdict,
      credibilityScore: newResult.credibilityScore,
      aiProbability: newResult.aiProbability,
      result: newResult,
      meta: newMeta,
      timestamp: new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    const updated = [entry, ...history].slice(0, 5);
    setHistory(updated);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch {
      // Abaikan jika penuh
    }
  };

  const buildPlainReport = () => {
    if (!analysis) return '';
    const claimsText = analysis.extractedClaims?.length
      ? analysis.extractedClaims
          .map((c, i) => `${i + 1}. [${c.status}] ${c.claim}\n   Penjelasan: ${c.explanation}`)
          .join('\n')
      : '-';

    const forensicText = analysis.forensicBreakdown?.length
      ? analysis.forensicBreakdown
          .map((f) => `- ${f.aspect} (${f.status}): ${f.detail}`)
          .join('\n')
      : '-';

    const recText = analysis.recommendations?.length
      ? analysis.recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n')
      : '-';

    const srcText = analysis.sources?.length
      ? analysis.sources.map((s) => `- ${s.title}: ${s.url}`).join('\n')
      : 'Tidak ada tautan eksternal tambahan.';

    return [
      '=== LAPORAN PEMERIKSAAN VERIFAI ===',
      `Status Putusan   : ${analysis.verdict}`,
      `Kategori Konten  : ${analysis.category}`,
      `Tingkat Risiko   : ${analysis.riskLevel}`,
      `Validitas Fakta  : ${analysis.credibilityScore}%`,
      `Indikasi AI      : ${analysis.aiProbability}%`,
      `Keyakinan Sistem : ${analysis.confidenceScore}%`,
      '',
      'RINGKASAN EKSEKUTIF:',
      analysis.summary,
      '',
      'VERIFIKASI KLAIM UTAMA:',
      claimsText,
      '',
      'BEDAH FORENSIK:',
      forensicText,
      '',
      'REKOMENDASI TINDAKAN:',
      recText,
      '',
      'SUMBER REFERENSI:',
      srcText,
    ].join('\n');
  };

  const handleCopyResult = () => {
    const text = buildPlainReport();
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadReport = () => {
    const text = buildPlainReport();
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-VerifAI-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerify = async () => {
    if (!textInput.trim() && !file) {
      setErrorMsg('Masukkan teks klaim/berita atau unggah sebuah gambar terlebih dahulu.');
      return;
    }

    setLoading(true);
    setAnalysis(null);
    setMeta(null);
    setErrorMsg('');

    try {
      const response = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: textInput.trim(),
          imageBase64: file ? file.base64 : null,
          mimeType: file ? file.mimeType : null,
          enableSearch,
          mode:
            file && textInput.trim()
              ? 'Multimodal (Visual & Teks)'
              : file
              ? 'Forensik Gambar & Teks Visual'
              : 'Verifikasi Fakta & Deteksi Teks AI',
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Terjadi gangguan pada server saat memverifikasi konten.');
      }

      setAnalysis(data.result);
      setMeta(data.meta);
      saveToHistory(
        data.result,
        data.meta,
        textInput.trim() ? textInput.trim().slice(0, 65) : file?.name
      );

      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Helper styling konsisten
  const getVerdictTheme = (verdict = '') => {
    const v = verdict.toUpperCase();
    if (v.includes('ASLI') || v.includes('TERVERIFIKASI')) {
      return {
        box: 'bg-emerald-950/50 border-emerald-700/60',
        pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        title: 'text-emerald-300',
        icon: <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />,
      };
    }
    if (v.includes('HOAKS') || v.includes('PENIPUAN')) {
      return {
        box: 'bg-red-950/60 border-red-700/70',
        pill: 'bg-red-500/20 text-red-300 border-red-500/40',
        title: 'text-red-300',
        icon: <XCircle className="w-8 h-8 text-red-400 shrink-0" />,
      };
    }
    if (v.includes('INDIKASI AI')) {
      return {
        box: 'bg-purple-950/50 border-purple-700/60',
        pill: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        title: 'text-purple-300',
        icon: <Sparkles className="w-8 h-8 text-purple-400 shrink-0" />,
      };
    }
    return {
      box: 'bg-amber-950/50 border-amber-700/60',
      pill: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      title: 'text-amber-300',
      icon: <AlertTriangle className="w-8 h-8 text-amber-400 shrink-0" />,
    };
  };

  const getStatusBadge = (status = '') => {
    const s = status.toUpperCase();
    if (s === 'BENAR' || s === 'AMAN') {
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    }
    if (s === 'SALAH' || s === 'BAHAYA') {
      return 'bg-red-500/15 text-red-300 border-red-500/30';
    }
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  };

  const getBarTone = (score, invert = false) => {
    const effective = invert ? 100 - score : score;
    if (effective >= 70) return { text: 'text-emerald-400', bar: 'bg-emerald-500' };
    if (effective >= 40) return { text: 'text-amber-400', bar: 'bg-amber-500' };
    return { text: 'text-red-400', bar: 'bg-red-500' };
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-blue-600 selection:text-white">
      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-900/75 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-xl shadow-lg shadow-blue-600/30">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-white">VerifAI</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Forensik v2.0
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                Deteksi Rekayasa AI & Verifikasi Fakta Real-Time
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>Riwayat ({history.length})</span>
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Search Grounding Siap
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl w-full mx-auto px-4 py-8 sm:py-10 space-y-7">
        {/* Panel Riwayat Dropdown */}
        {showHistory && history.length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <History className="w-4 h-4 text-blue-400" /> 5 Pemeriksaan Terakhir
              </h2>
              <button
                type="button"
                onClick={() => {
                  setHistory([]);
                  localStorage.removeItem(HISTORY_KEY);
                  setShowHistory(false);
                }}
                className="text-xs text-red-400 hover:underline cursor-pointer"
              >
                Hapus Semua
              </button>
            </div>
            <div className="divide-y divide-slate-800/80">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setAnalysis(item.result);
                    setMeta(item.meta);
                    setShowHistory(false);
                  }}
                  className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-800/50 rounded-lg transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-200 truncate">{item.snippet}</p>
                    <p className="text-xs text-slate-500">
                      {item.verdict} • Validitas {item.credibilityScore}% • {item.timestamp}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hero */}
        <div className="text-center space-y-2.5 max-w-2xl mx-auto">
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            Verifikasi fakta berita & deteksi rekayasa AI secara akurat.
          </h1>
          <p className="text-slate-400 text-sm sm:text-base">
            Unggah poster, tangkapan layar (bisa langsung <kbd className="px-1.5 py-0.5 text-xs bg-slate-800 border border-slate-700 rounded">Cmd+V</kbd>), atau tempel pesan berantai untuk dicek silang dengan sumber tepercaya.
          </p>
        </div>

        {/* Form Input Utama */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-7 shadow-2xl space-y-6">
          {/* Tabs Mode */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800 text-xs sm:text-sm font-medium">
              {[
                { id: 'semua', label: 'Multimodal', icon: Sparkles },
                { id: 'teks', label: 'Teks / Klaim', icon: FileText },
                { id: 'gambar', label: 'Gambar', icon: ImageIcon },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-blue-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Toggle Google Search Grounding */}
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-300 bg-slate-950 px-3.5 py-2 rounded-xl border border-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enableSearch}
                onChange={(e) => setEnableSearch(e.target.checked)}
                className="accent-blue-500 w-4 h-4 rounded cursor-pointer"
              />
              <Globe className="w-4 h-4 text-blue-400" />
              <span>Cek Fakta Live (Google Search)</span>
            </label>
          </div>

          {/* Area Upload Gambar */}
          {(activeTab === 'semua' || activeTab === 'gambar') && (
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Media Visual / Poster / Tangkapan Layar
              </label>

              {!imagePreview ? (
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  className="flex flex-col items-center justify-center w-full h-36 border-2 border-slate-800 border-dashed rounded-xl cursor-pointer bg-slate-950/60 hover:bg-slate-800/40 hover:border-blue-500/60 transition group"
                >
                  <div className="flex flex-col items-center justify-center text-center px-4">
                    <UploadCloud className="w-8 h-8 text-slate-400 group-hover:text-blue-400 mb-2 transition" />
                    <p className="text-sm text-slate-300">
                      <span className="font-semibold text-blue-400">Klik untuk pilih gambar</span>, seret ke sini, atau tekan <span className="font-semibold text-slate-200">Paste (Cmd/Ctrl+V)</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1">JPG, PNG, WEBP — otomatis dioptimalkan untuk analisis forensik</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleFileChange}
                  />
                </label>
              ) : (
                <div className="flex items-center justify-between gap-4 p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={imagePreview}
                      alt="Pratinjau"
                      className="w-16 h-16 object-cover rounded-lg border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                          Visual Siap Diperiksa
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {file?.dimensions} • {file?.sizeKB} KB
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-200 truncate">{file?.name}</p>
                      <p className="text-xs text-slate-400">
                        Sistem akan mengekstrak klaim teks, logo, tanggal, dan anomali AI di gambar.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearImage}
                    className="p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition shrink-0 cursor-pointer"
                    title="Hapus Gambar"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Area Input Teks */}
          {(activeTab === 'semua' || activeTab === 'teks' || imagePreview) && (
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {imagePreview ? 'Konteks atau Pertanyaan Tambahan (Opsional)' : 'Teks Berita / Pesan Berantai / Klaim'}
                </label>
                <span className="text-xs text-slate-500">{textInput.length} karakter</span>
              </div>
              <textarea
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/80 text-sm leading-relaxed resize-y"
                rows="4"
                placeholder={
                  imagePreview
                    ? 'Contoh: Apakah poster program ini resmi dari pemerintah atau penipuan? Apakah foto ini buatan AI?'
                    : 'Tempelkan isi berita, broadcast WhatsApp, atau klaim yang ingin diverifikasi...'
                }
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
              />
            </div>
          )}

          {/* Contoh Cepat */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 flex items-center gap-1 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" /> Contoh Cepat:
            </span>
            {sampleCases.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setTextInput(sample.text)}
                className="text-xs bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                {sample.label}
              </button>
            ))}
          </div>

          {/* Tombol Aksi */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleVerify}
              disabled={loading}
              className="flex-1 flex justify-center items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3.5 px-6 rounded-xl shadow-lg shadow-blue-600/25 transition disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin w-5 h-5" />
                  <span>Menganalisis Data...</span>
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  <span>Verifikasi Sekarang</span>
                </>
              )}
            </button>

            {(textInput || file || analysis) && (
              <button
                type="button"
                onClick={handleReset}
                disabled={loading}
                className="p-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 transition cursor-pointer"
                title="Reset Formulir"
              >
                <RefreshCw className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Progress Status saat Loading */}
          {loading && loadingStep && (
            <div className="bg-blue-950/30 border border-blue-800/40 rounded-xl px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-blue-200">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
              <span>{loadingStep}</span>
            </div>
          )}
        </section>

        {/* Box Error */}
        {errorMsg && (
          <div className="bg-red-950/60 border border-red-800/80 text-red-200 p-4 rounded-xl flex items-start gap-3 shadow-lg">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-semibold text-red-300">Gagal Memproses Permintaan</p>
              <p className="leading-relaxed break-words">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* Dasbor Hasil Forensik Advance */}
        {analysis && (
          <section
            ref={resultRef}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-7 shadow-2xl space-y-6"
          >
            {/* 1. Banner Putusan Utama */}
            {(() => {
              const theme = getVerdictTheme(analysis.verdict);
              return (
                <div className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${theme.box}`}>
                  <div className="flex items-start sm:items-center gap-3.5">
                    {theme.icon}
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-300/80">
                          Putusan Forensik VerifAI
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-950/60 text-slate-300 border border-slate-700/60">
                          {analysis.category}
                        </span>
                      </div>
                      <h2 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${theme.title}`}>
                        {analysis.verdict}
                      </h2>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <span className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${theme.pill}`}>
                      Risiko: {analysis.riskLevel}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* 2. Tiga Metrik Skor Akurasi */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  title: 'Validitas & Kebenaran Data',
                  value: analysis.credibilityScore,
                  invert: false,
                  desc: 'Tinggi berarti selaras dengan fakta resmi.',
                },
                {
                  title: 'Indikasi Rekayasa / AI',
                  value: analysis.aiProbability,
                  invert: true,
                  desc: 'Rendah berarti visual/teks cenderung alami.',
                },
                {
                  title: 'Keyakinan Sistem',
                  value: analysis.confidenceScore,
                  invert: false,
                  desc: 'Tingkat kelengkapan bukti saat pemeriksaan.',
                },
              ].map((metric, idx) => {
                const tone = getBarTone(metric.value, metric.invert);
                return (
                  <div
                    key={idx}
                    className="bg-slate-950 border border-slate-800/80 p-4 rounded-xl space-y-2.5"
                  >
                    <div className="flex justify-between items-center text-xs font-medium">
                      <span className="text-slate-400">{metric.title}</span>
                      <span className={`text-base font-extrabold ${tone.text}`}>
                        {metric.value}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${tone.bar} rounded-full transition-all duration-700`}
                        style={{ width: `${Math.max(metric.value, 3)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{metric.desc}</p>
                  </div>
                );
              })}
            </div>

            {/* 3. Ringkasan Eksekutif */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Ringkasan Eksekutif
              </h3>
              <p className="text-slate-100 text-sm sm:text-base leading-relaxed bg-slate-950/70 p-4 rounded-xl border border-slate-800/70">
                {analysis.summary}
              </p>
            </div>

            {/* 4. Verifikasi Klaim Spesifik */}
            {analysis.extractedClaims && analysis.extractedClaims.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                  <Eye className="w-4 h-4" /> Klaim Utama yang Diperiksa
                </h3>
                <div className="space-y-2.5">
                  {analysis.extractedClaims.map((item, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950/70 border border-slate-800/70 rounded-xl p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-100 flex-1">
                          "{item.claim}"
                        </p>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${getStatusBadge(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {item.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. Bedah Forensik 3 Aspek */}
            {analysis.forensicBreakdown && analysis.forensicBreakdown.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> Bedah Forensik Terstruktur
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {analysis.forensicBreakdown.map((item, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950/60 border border-slate-800/70 rounded-xl p-4 flex flex-col justify-between space-y-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-bold text-slate-200">{item.aspect}</h4>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${getStatusBadge(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 6. Sumber Referensi Terverifikasi (dari Google Search Grounding) */}
            {analysis.sources && analysis.sources.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Globe className="w-4 h-4" /> Sumber Referensi Web Terverifikasi
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {analysis.sources.map((src, idx) => (
                    <a
                      key={idx}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/40 transition group"
                    >
                      <span className="text-xs text-slate-300 group-hover:text-emerald-300 truncate font-medium">
                        {src.title}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* 7. Rekomendasi Tindakan */}
            {analysis.recommendations && analysis.recommendations.length > 0 && (
              <div className="bg-blue-950/30 border border-blue-800/40 p-4 sm:p-5 rounded-xl space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                  Saran & Langkah Bijak
                </h3>
                <ul className="space-y-2">
                  {analysis.recommendations.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200">
                      <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 8. Footer Metadata & Tombol Ekspor */}
            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-slate-400" />
                  Engine: <strong className="text-slate-300">{meta?.modelUsed || 'Gemini'}</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-slate-400" />
                  Grounding:{' '}
                  <strong className={meta?.groundingActive ? 'text-emerald-400' : 'text-amber-400'}>
                    {meta?.groundingActive ? 'Aktif (Live Web)' : 'Mode Standar'}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyResult}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Tersalin!' : 'Salin'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh .txt</span>
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-900 py-6 text-center text-xs text-slate-500 px-4">
        VerifAI v2.0 — Sistem Forensik Konten AI & Verifikasi Fakta Real-Time
      </footer>
      <Analytics />
    </div>
  );
}