
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

//Vibe coded by ammaar@google.com

import { GoogleGenAI } from '@google/genai';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';

import { Artifact, Session, ComponentVariation } from './types';
import { generateId } from './utils';

import DottedGlowBackground from './components/DottedGlowBackground';
import ArtifactCard from './components/ArtifactCard';
import SideDrawer from './components/SideDrawer';
import { 
    ThinkingIcon, 
    CodeIcon, 
    SparklesIcon, 
    ArrowLeftIcon, 
    ArrowRightIcon, 
    GridIcon 
} from './components/Icons';

function App() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionIndex, setCurrentSessionIndex] = useState<number>(-1);
  const [focusedArtifactIndex, setFocusedArtifactIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [drawerState, setDrawerState] = useState<{
      isOpen: boolean;
      mode: 'code' | 'variations' | null;
      title: string;
      data: any; 
  }>({ isOpen: false, mode: null, title: '', data: null });

  const [componentVariations, setComponentVariations] = useState<ComponentVariation[]>([]);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const hasAutoTriggered = useRef(false);

  const handleSendMessage = useCallback(async (manualPrompt: string) => {
    if (isLoading) return;
    setIsLoading(true);
    const sessionId = generateId();

    const placeholderArtifacts: Artifact[] = Array(3).fill(null).map((_, i) => ({
        id: `${sessionId}_${i}`,
        styleName: 'Analizuojama...',
        html: '',
        status: 'streaming',
    }));

    const newSession: Session = {
        id: sessionId,
        prompt: manualPrompt,
        timestamp: Date.now(),
        artifacts: placeholderArtifacts
    };

    setSessions(prev => [...prev, newSession]);
    setCurrentSessionIndex(sessions.length); 

    try {
        const apiKey = process.env.API_KEY;
        if (!apiKey) throw new Error("API_KEY missing");
        const ai = new GoogleGenAI({ apiKey });

        const stylePrompt = `
Generate 3 distinct design directions for a cold/weather UI. 
The theme is "Detailed Coldest Point in Lithuania Tracker".
Directions should focus on data density and aesthetics.
Return ONLY a raw JSON array of 3 creative names in Lithuanian (e.g. ["Hi-Tech Šerkšnas", "Meteo Stiklo Skydelis", "Krištolinė Duomenų Matrica"]).
        `.trim();

        const styleResponse = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: { role: 'user', parts: [{ text: stylePrompt }] }
        });

        let generatedStyles: string[] = [];
        const jsonMatch = (styleResponse.text || '[]').match(/\[[\s\S]*\]/);
        if (jsonMatch) try { generatedStyles = JSON.parse(jsonMatch[0]); } catch (e) {}
        
        if (!generatedStyles || generatedStyles.length < 3) {
            generatedStyles = ["Ledinis Stilius", "Šerkšno Efektas", "Žiemos Minimalizmas"];
        }

        setSessions(prev => prev.map(s => s.id === sessionId ? {
            ...s,
            artifacts: s.artifacts.map((art, i) => ({ ...art, styleName: generatedStyles[i] }))
        } : s));

        const generateArtifact = async (artifact: Artifact, styleInstruction: string) => {
            try {
                const prompt = `
Create a high-fidelity UI component showing the COLDEST place in Lithuania RIGHT NOW.
DIRECTION: ${styleInstruction}.

ACTION: Use Google Search to find the latest weather data from Meteo.lt or other reliable sources. 
Identify the station with the lowest temperature and capture THESE EXACT METRICS:
1. Faktinė temperatūra (°C)
2. Juntamoji temperatūra (°C)
3. Santykinė drėgmė (%)
4. Vėjo greitis (m/s)

**UI RULES:**
1. Ultra-modern "frosty" aesthetic (Glassmorphism, blurs, glow).
2. Display the City/Station name very prominently.
3. You MUST include a dedicated section for the 4 metrics listed above with their Lithuanian labels.
4. Use a clean, sans-serif font (e.g., Inter).
5. Add a "Atnaujinta:" timestamp.
6. Use smooth entry and hover animations.
7. Return ONLY RAW HTML/CSS. No markdown.
                `.trim();

                const responseStream = await ai.models.generateContentStream({
                    model: 'gemini-3-flash-preview',
                    contents: [{ parts: [{ text: prompt }], role: "user" }],
                    config: { tools: [{ googleSearch: {} }] }
                });

                let accumulatedHtml = '';
                for await (const chunk of responseStream) {
                    accumulatedHtml += chunk.text;
                    setSessions(prev => prev.map(sess => sess.id === sessionId ? {
                        ...sess,
                        artifacts: sess.artifacts.map(art => art.id === artifact.id ? { ...art, html: accumulatedHtml } : art)
                    } : sess));
                }
                
                let finalHtml = accumulatedHtml.replace(/```html|```/g, '').trim();
                setSessions(prev => prev.map(sess => sess.id === sessionId ? {
                    ...sess,
                    artifacts: sess.artifacts.map(art => art.id === artifact.id ? { ...art, html: finalHtml, status: 'complete' } : art)
                } : sess));

            } catch (e: any) {
                console.error(e);
            }
        };

        await Promise.all(placeholderArtifacts.map((art, i) => generateArtifact(art, generatedStyles[i])));

    } catch (e) {
        console.error(e);
    } finally {
        setIsLoading(false);
    }
  }, [isLoading, sessions.length]);

  useEffect(() => {
    if (!hasAutoTriggered.current) {
        hasAutoTriggered.current = true;
        handleSendMessage("Kur dabar Lietuvoje šalčiausia? Reikia detalios informacijos.");
    }
  }, [handleSendMessage]);

  const handleGenerateVariations = useCallback(async () => {
    const currentSession = sessions[currentSessionIndex];
    if (!currentSession || focusedArtifactIndex === null) return;
    const currentArtifact = currentSession.artifacts[focusedArtifactIndex];

    setIsLoading(true);
    setComponentVariations([]);
    setDrawerState({ isOpen: true, mode: 'variations', title: 'Variacijos', data: currentArtifact.id });

    try {
        const apiKey = process.env.API_KEY;
        const ai = new GoogleGenAI({ apiKey });
        const prompt = `Generate 3 radical visual variations of this weather UI. Use JSON format: { "name": "...", "html": "..." }`.trim();

        const responseStream = await ai.models.generateContentStream({
            model: 'gemini-3-flash-preview',
             contents: [{ parts: [{ text: prompt }], role: 'user' }]
        });

        const parseJsonStream = async function* (stream: AsyncGenerator<{ text: string }>) {
            let buffer = '';
            for await (const chunk of stream) {
                buffer += chunk.text;
                let start = buffer.indexOf('{');
                let end = buffer.lastIndexOf('}');
                if (start !== -1 && end !== -1 && end > start) {
                    try { yield JSON.parse(buffer.substring(start, end + 1)); } catch(e) {}
                }
            }
        };

        for await (const variation of parseJsonStream(responseStream)) {
            if (variation.name && variation.html) setComponentVariations(prev => [...prev, variation]);
        }
    } catch (e) {
        console.error(e);
    } finally {
        setIsLoading(false);
    }
  }, [sessions, currentSessionIndex, focusedArtifactIndex]);

  const hasStarted = sessions.length > 0 || isLoading;
  const currentSession = sessions[currentSessionIndex];

  return (
    <>
        <SideDrawer isOpen={drawerState.isOpen} onClose={() => setDrawerState(s => ({...s, isOpen: false}))} title={drawerState.title}>
            {isLoading && componentVariations.length === 0 && <div className="loading-state"><ThinkingIcon /> Kuriamos variacijos...</div>}
            {drawerState.mode === 'code' && <pre className="code-block"><code>{drawerState.data}</code></pre>}
            {drawerState.mode === 'variations' && (
                <div className="sexy-grid">
                    {componentVariations.map((v, i) => (
                         <div key={i} className="sexy-card" onClick={() => {
                             setSessions(prev => prev.map((s, si) => si === currentSessionIndex ? {...s, artifacts: s.artifacts.map((a, ai) => ai === focusedArtifactIndex ? {...a, html: v.html} : a)} : s));
                             setDrawerState(s => ({...s, isOpen: false}));
                         }}>
                             <div className="sexy-preview"><iframe srcDoc={v.html} title={v.name} /></div>
                             <div className="sexy-label">{v.name}</div>
                         </div>
                    ))}
                </div>
            )}
        </SideDrawer>

        <div className="immersive-app">
            <DottedGlowBackground gap={24} radius={1.5} color="rgba(255, 255, 255, 0.01)" glowColor="rgba(100, 200, 255, 0.2)" speedScale={0.3} />

            <div className={`stage-container ${focusedArtifactIndex !== null ? 'mode-focus' : 'mode-split'}`}>
                 <div className={`empty-state ${hasStarted ? 'fade-out' : ''}`}>
                     <div className="empty-content">
                         <h1 style={{ background: 'linear-gradient(to bottom, #fff, #99d6ff)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Šalčio Seklys</h1>
                         <p>Ieškoma šalčiausio taško ir detalių duomenų...</p>
                         <div className="loading-indicator" style={{ marginTop: '20px' }}>
                             <ThinkingIcon />
                         </div>
                     </div>
                 </div>

                {sessions.map((session, sIndex) => (
                    <div key={session.id} className={`session-group ${sIndex === currentSessionIndex ? 'active-session' : (sIndex < currentSessionIndex ? 'past-session' : 'future-session')}`}>
                        <div className="artifact-grid" ref={sIndex === currentSessionIndex ? gridScrollRef : null}>
                            {session.artifacts.map((artifact, aIndex) => (
                                <ArtifactCard 
                                    key={artifact.id}
                                    artifact={artifact}
                                    isFocused={focusedArtifactIndex === aIndex}
                                    onClick={() => setFocusedArtifactIndex(aIndex)}
                                />
                            ))}
                        </div>
                    </div>
                ))}
            </div>

            <div className={`action-bar ${focusedArtifactIndex !== null ? 'visible' : ''}`}>
                 <div className="active-prompt-label">Dabartinė šalčiausia vieta Lietuvoje (Detalūs duomenys)</div>
                 <div className="action-buttons">
                    <button onClick={() => setFocusedArtifactIndex(null)}><GridIcon /> Visi dizainai</button>
                    <button onClick={handleGenerateVariations} disabled={isLoading}><SparklesIcon /> Variacijos</button>
                    <button onClick={() => setDrawerState({ isOpen: true, mode: 'code', title: 'Kodas', data: currentSession?.artifacts[focusedArtifactIndex || 0].html })}><CodeIcon /> Kodas</button>
                 </div>
            </div>

            {isLoading && !sessions[0]?.artifacts[0]?.html && (
                <div style={{ position: 'fixed', bottom: '40px', color: '#888', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <ThinkingIcon /> <span>Renkama: temp, vėjas, drėgmė...</span>
                </div>
            )}
        </div>
    </>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<React.StrictMode><App /></React.StrictMode>);
}
