
import React, { useState, useRef, useEffect } from 'react';
import { Camera, PieChart, Plus, History, Check, X, Loader2, Utensils, Zap, Flame, Droplets, ChevronLeft } from 'lucide-react';

// --- API Utility ---
const analyzeImageWithGemini = async (base64Data, mimeType) => {
  const apiKey = "AIzaSyAH8tdIcpFiNsKRmQ_-GwC63h24pSyRmq4"; // Execution environment provides the key at runtime
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;

  const prompt = `Analyze this image of food. Identify the primary food item(s) and provide a reasonable estimate of the nutritional information per standard serving shown. 
  If the image is clearly not food, set foodName to "Not recognized as food" and all numeric values to 0.
  Return ONLY a JSON object matching this schema. Do not include markdown formatting or extra text.`;

  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          { inlineData: { mimeType: mimeType, data: base64Data } }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          foodName: { type: "STRING" },
          calories: { type: "INTEGER" },
          protein: { type: "INTEGER" },
          carbs: { type: "INTEGER" },
          fats: { type: "INTEGER" }
        },
        required: ["foodName", "calories", "protein", "carbs", "fats"]
      }
    }
  };

  // Exponential backoff retry logic
  const maxRetries = 5;
  const delays = [1000, 2000, 4000, 8000, 16000];

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      const textResponse = result.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (!textResponse) throw new Error("No text in response");

      return JSON.parse(textResponse);
    } catch (error) {
      if (attempt === maxRetries) {
        console.error("Max retries reached:", error);
        throw new Error("Failed to analyze image after multiple attempts. Please try again.");
      }
      await new Promise(res => setTimeout(res, delays[attempt]));
    }
  }
};

// --- Components ---

const CircularProgress = ({ value, max, colorClass, size = "large" }) => {
  const radius = size === "large" ? 56 : 24;
  const stroke = size === "large" ? 12 : 6;
  const normalizedRadius = radius - stroke * 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const safeValue = Math.min(value, max);
  const strokeDashoffset = circumference - (safeValue / max) * circumference;

  const svgSize = size === "large" ? "w-40 h-40" : "w-16 h-16";
  const center = size === "large" ? 80 : 32;

  return (
    <div className={`relative flex items-center justify-center ${svgSize}`}>
      <svg className="absolute transform -rotate-90 w-full h-full">
        <circle
          stroke="currentColor"
          fill="transparent"
          strokeWidth={stroke}
          r={normalizedRadius}
          cx={center}
          cy={center}
          className="text-gray-100 dark:text-slate-800"
        />
        <circle
          stroke="currentColor"
          fill="transparent"
          strokeWidth={stroke}
          strokeDasharray={circumference + ' ' + circumference}
          style={{ strokeDashoffset, transition: 'stroke-dashoffset 0.8s ease-in-out' }}
          strokeLinecap="round"
          r={normalizedRadius}
          cx={center}
          cy={center}
          className={colorClass}
        />
      </svg>
      {size === "large" && (
        <div className="absolute flex flex-col items-center">
          <span className="text-3xl font-bold text-slate-800 dark:text-white">{value}</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">/ {max} kcal</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  const [activeTab, setActiveTab] = useState('tracker');
  const [dailyLogs, setDailyLogs] = useState([]);
  
  // Scanner State
  const [selectedImage, setSelectedImage] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');
  
  const fileInputRef = useRef(null);

  // Totals
  const totalCalories = dailyLogs.reduce((sum, log) => sum + log.calories, 0);
  const totalProtein = dailyLogs.reduce((sum, log) => sum + log.protein, 0);
  const totalCarbs = dailyLogs.reduce((sum, log) => sum + log.carbs, 0);
  const totalFats = dailyLogs.reduce((sum, log) => sum + log.fats, 0);

  // Goals
  const goals = { calories: 2000, protein: 120, carbs: 250, fats: 65 };

  const handleImageCapture = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setScanError('');
    setScanResult(null);

    const reader = new FileReader();
    reader.onloadend = () => {
      setSelectedImage({
        dataUrl: reader.result,
        file: file
      });
    };
    reader.readAsDataURL(file);
  };

  const processImage = async () => {
    if (!selectedImage) return;
    
    setIsScanning(true);
    setScanError('');
    
    try {
      // Extract base64 and mime type
      const base64Data = selectedImage.dataUrl.split(',')[1];
      const mimeType = selectedImage.file.type;
      
      const result = await analyzeImageWithGemini(base64Data, mimeType);
      
      if (result.foodName === "Not recognized as food") {
        setScanError("We couldn't recognize any food in this image. Please try again with a clearer picture.");
      } else {
        setScanResult(result);
      }
    } catch (err) {
      setScanError(err.message || "An error occurred while analyzing the image.");
    } finally {
      setIsScanning(false);
    }
  };

  const addToLog = () => {
    if (!scanResult) return;
    
    const newLog = {
      id: Date.now().toString(),
      ...scanResult,
      timestamp: new Date(),
      imageUrl: selectedImage.dataUrl
    };
    
    setDailyLogs([newLog, ...dailyLogs]);
    
    // Reset scanner and switch tab
    setSelectedImage(null);
    setScanResult(null);
    setActiveTab('tracker');
  };

  const resetScanner = () => {
    setSelectedImage(null);
    setScanResult(null);
    setScanError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 dark:bg-slate-900 font-sans text-slate-800 dark:text-slate-100">
      
      {/* Header */}
      <header className="px-6 py-5 bg-white dark:bg-slate-800 shadow-sm z-10 sticky top-0">
        <div className="flex items-center justify-between max-w-md mx-auto">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900 rounded-xl text-emerald-600 dark:text-emerald-400">
              <Utensils size={24} strokeWidth={2.5} />
            </div>
            <h1 className="text-xl font-bold tracking-tight">Nutri<span className="text-emerald-500">Scan</span></h1>
          </div>
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-md mx-auto pb-24 relative overflow-x-hidden">
        
        {/* TRACKER VIEW */}
        <div className={`absolute w-full px-6 py-6 transition-all duration-300 ease-in-out ${activeTab === 'tracker' ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0 pointer-events-none'}`}>
          
          <section className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-sm border border-slate-100 dark:border-slate-700 mb-6">
            <h2 className="text-lg font-semibold mb-6">Daily Summary</h2>
            
            <div className="flex flex-col items-center mb-8">
              <CircularProgress 
                value={totalCalories} 
                max={goals.calories} 
                colorClass={totalCalories > goals.calories ? "text-rose-500" : "text-emerald-500"} 
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="flex flex-col items-center p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-2xl">
                <div className="text-indigo-500 mb-1"><Zap size={18} /></div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Protein</span>
                <span className="text-sm font-bold mt-1">{totalProtein}g <span className="text-xs font-normal text-slate-400">/{goals.protein}</span></span>
                <div className="w-full bg-indigo-200 dark:bg-indigo-900 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-indigo-500 h-full rounded-full transition-all" style={{ width: `${Math.min(100, (totalProtein/goals.protein)*100)}%` }}></div>
                </div>
              </div>
              <div className="flex flex-col items-center p-3 bg-amber-50 dark:bg-amber-900/30 rounded-2xl">
                <div className="text-amber-500 mb-1"><Flame size={18} /></div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Carbs</span>
                <span className="text-sm font-bold mt-1">{totalCarbs}g <span className="text-xs font-normal text-slate-400">/{goals.carbs}</span></span>
                <div className="w-full bg-amber-200 dark:bg-amber-900 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-amber-500 h-full rounded-full transition-all" style={{ width: `${Math.min(100, (totalCarbs/goals.carbs)*100)}%` }}></div>
                </div>
              </div>
              <div className="flex flex-col items-center p-3 bg-rose-50 dark:bg-rose-900/30 rounded-2xl">
                <div className="text-rose-500 mb-1"><Droplets size={18} /></div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Fats</span>
                <span className="text-sm font-bold mt-1">{totalFats}g <span className="text-xs font-normal text-slate-400">/{goals.fats}</span></span>
                <div className="w-full bg-rose-200 dark:bg-rose-900 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-rose-500 h-full rounded-full transition-all" style={{ width: `${Math.min(100, (totalFats/goals.fats)*100)}%` }}></div>
                </div>
              </div>
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">Today's Meals</h2>
              <span className="text-sm text-slate-500">{dailyLogs.length} items</span>
            </div>
            
            {dailyLogs.length === 0 ? (
              <div className="text-center py-10 px-4 bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-400 mb-3">
                  <History size={24} />
                </div>
                <p className="text-slate-500 dark:text-slate-400 text-sm">No food logged yet today.<br/>Tap the scanner to add a meal!</p>
              </div>
            ) : (
              <div className="space-y-3">
                {dailyLogs.map(log => (
                  <div key={log.id} className="flex items-center p-3 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 gap-4">
                    <div className="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 bg-slate-100 dark:bg-slate-700">
                      <img src={log.imageUrl} alt={log.foodName} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-slate-800 dark:text-slate-100 truncate">{log.foodName}</h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex gap-2">
                        <span>{log.protein}g P</span> • 
                        <span>{log.carbs}g C</span> • 
                        <span>{log.fats}g F</span>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">{log.calories}</span>
                      <span className="text-xs block text-slate-500">kcal</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* SCANNER VIEW */}
        <div className={`absolute w-full px-6 py-6 transition-all duration-300 ease-in-out ${activeTab === 'scanner' ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0 pointer-events-none'}`}>
          
          <div className="flex items-center mb-6">
            <h2 className="text-2xl font-bold">Food Scanner</h2>
          </div>

          {!selectedImage ? (
            <div className="bg-white dark:bg-slate-800 rounded-3xl p-8 shadow-sm border border-slate-100 dark:border-slate-700 text-center">
              <div className="w-24 h-24 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6">
                <Camera size={40} strokeWidth={1.5} />
              </div>
              <h3 className="text-xl font-semibold mb-2">Scan your meal</h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-8 px-4">
                Take a picture of your food to instantly get nutritional estimates using AI.
              </p>
              
              <input 
                type="file" 
                accept="image/*" 
                capture="environment" 
                className="hidden" 
                ref={fileInputRef}
                onChange={handleImageCapture}
              />
              
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-4 px-6 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-white font-semibold rounded-2xl shadow-lg shadow-emerald-500/30 transition-all flex items-center justify-center gap-2"
              >
                <Camera size={20} />
                Open Camera
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Image Preview */}
              <div className="relative rounded-3xl overflow-hidden shadow-md bg-black">
                <img src={selectedImage.dataUrl} alt="Food to scan" className={`w-full h-64 object-cover transition-opacity ${isScanning ? 'opacity-50' : 'opacity-100'}`} />
                
                {!isScanning && !scanResult && (
                  <button onClick={resetScanner} className="absolute top-4 left-4 p-2 bg-black/50 text-white rounded-full backdrop-blur-sm">
                    <ChevronLeft size={20} />
                  </button>
                )}
                
                {isScanning && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
                    <Loader2 size={40} className="animate-spin mb-3 text-emerald-400" />
                    <span className="font-medium text-shadow bg-black/40 px-4 py-1 rounded-full backdrop-blur-sm">Analyzing image...</span>
                  </div>
                )}
              </div>

              {/* Error State */}
              {scanError && (
                <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 p-4 rounded-2xl flex flex-col items-center text-center">
                  <X size={32} className="mb-2" />
                  <p className="text-sm font-medium">{scanError}</p>
                  <button onClick={resetScanner} className="mt-4 px-4 py-2 bg-white dark:bg-slate-800 rounded-lg text-sm font-semibold shadow-sm">
                    Try Again
                  </button>
                </div>
              )}

              {/* Action Button (Pre-scan) */}
              {!isScanning && !scanResult && !scanError && (
                <button 
                  onClick={processImage}
                  className="w-full py-4 px-6 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-2xl shadow-lg shadow-emerald-500/30 transition-all flex items-center justify-center gap-2"
                >
                  <Zap size={20} />
                  Analyze Nutrition
                </button>
              )}

              {/* Result Card */}
              {scanResult && !scanError && (
                <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-sm border border-slate-100 dark:border-slate-700 animate-in slide-in-from-bottom-4 fade-in duration-300">
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <span className="text-xs font-bold tracking-wider text-emerald-500 uppercase">Analysis Complete</span>
                      <h3 className="text-xl font-bold mt-1 capitalize">{scanResult.foodName}</h3>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black text-slate-800 dark:text-white">{scanResult.calories}</div>
                      <div className="text-xs text-slate-500 uppercase font-semibold">Calories</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mb-6">
                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl text-center">
                      <div className="text-lg font-bold text-indigo-500">{scanResult.protein}g</div>
                      <div className="text-xs text-slate-500">Protein</div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl text-center">
                      <div className="text-lg font-bold text-amber-500">{scanResult.carbs}g</div>
                      <div className="text-xs text-slate-500">Carbs</div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl text-center">
                      <div className="text-lg font-bold text-rose-500">{scanResult.fats}g</div>
                      <div className="text-xs text-slate-500">Fats</div>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <button onClick={resetScanner} className="flex-1 py-3 px-4 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-semibold rounded-xl transition-colors">
                      Retake
                    </button>
                    <button onClick={addToLog} className="flex-[2] py-3 px-4 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-xl shadow-md transition-colors flex items-center justify-center gap-2">
                      <Check size={18} />
                      Add to Diary
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

      </main>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 w-full bg-white dark:bg-slate-800 border-t border-slate-100 dark:border-slate-700 z-50 pb-safe">
        <div className="flex max-w-md mx-auto relative px-2">
          
          <button 
            onClick={() => setActiveTab('tracker')}
            className={`flex-1 py-4 flex flex-col items-center gap-1 transition-colors ${activeTab === 'tracker' ? 'text-emerald-500' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'}`}
          >
            <PieChart size={24} className={activeTab === 'tracker' ? 'fill-emerald-50 dark:fill-emerald-900/30' : ''} />
            <span className="text-[10px] font-semibold">Tracker</span>
          </button>

          {/* Floating Action Button Style Scanner Trigger */}
          <div className="relative -top-6 flex-shrink-0 px-4">
             <button 
              onClick={() => {
                setActiveTab('scanner');
                if(!selectedImage && activeTab === 'scanner') {
                    fileInputRef.current?.click();
                }
              }}
              className={`w-14 h-14 rounded-full flex items-center justify-center text-white shadow-xl transition-transform ${activeTab === 'scanner' ? 'bg-emerald-600 scale-95 shadow-emerald-500/20' : 'bg-emerald-500 hover:bg-emerald-600 hover:-translate-y-1 shadow-emerald-500/40'}`}
            >
              <Plus size={28} strokeWidth={2.5} className={activeTab === 'scanner' ? 'rotate-45 transition-transform' : 'transition-transform'} />
            </button>
          </div>

          <button 
            onClick={() => setActiveTab('scanner')}
            className={`flex-1 py-4 flex flex-col items-center gap-1 transition-colors ${activeTab === 'scanner' ? 'text-emerald-500' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'}`}
          >
            <Camera size={24} className={activeTab === 'scanner' ? 'fill-emerald-50 dark:fill-emerald-900/30' : ''} />
            <span className="text-[10px] font-semibold">Scan</span>
          </button>
        </div>
      </nav>

    </div>
  );
}