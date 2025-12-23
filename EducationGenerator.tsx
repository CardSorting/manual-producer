import React, { useState, useEffect, useRef } from 'react';
import { BookOpen, Layers, Image as ImageIcon, Printer, Plus, Trash2, Check, Loader2, Play, ChevronRight, FileText, Upload, X, CheckCircle2, RefreshCw, Download, Copy, AlertCircle, Edit3 } from 'lucide-react';
import { Button } from './components/ui/Button';
import { EducationState, Chapter, Fieldnote, EducationStyleId } from './types';
import { EDUCATION_STYLES, EXAMPLE_JSON_TEMPLATE } from './constants';
import { generateChapterContent, generateSectionImage } from './services/gemini';
import { LessonRenderer } from './components/education/LessonRenderer';
import { exportToPDFViaPrint, PrintSectionData } from './lib/print-utils';

const STEPS = [
  { id: 'structure', label: 'Structure', icon: BookOpen },
  { id: 'style', label: 'Style', icon: Layers },
  { id: 'materials', label: 'Materials', icon: ImageIcon },
  { id: 'produce', label: 'Produce', icon: Printer },
];

const MOCK_INITIAL_STATE: EducationState = {
  metadata: {
    title: 'The Architecture of Complexity',
    subject: 'Systems Engineering',
    targetAudience: 'Senior Engineers',
    difficultyLevel: 'Advanced',
    narrativeMode: 'assertion-bound',
    notes: 'Focus on failure modes.'
  },
  chapters: [
    {
      id: crypto.randomUUID(),
      title: 'Boundaries and Interfaces',
      assertion: {
        claim: 'Clear boundaries reduce cognitive load but increase integration cost.',
        scope: 'Applies to software modules and organizational teams. Does not cover physical hardware interfaces.'
      },
      narrative: {
        binding: true,
        text: ''
      },
      fieldnotes: {
        binding: false,
        intent: 'Observe where boundaries fail.',
        notes: [
          {
            id: 'fn-1',
            title: 'The Leaky Abstraction',
            observation: 'When underlying details surface through the interface, the boundary has failed.',
            type: 'pattern',
            confidence: 'high'
          }
        ]
      },
      constraints: {
        assertionCount: 1,
        narrativeRequired: true,
        fieldnotesOptional: true,
        narrativeMustStandAlone: true,
        fieldnotesMustNotBeReferenced: true
      }
    }
  ],
  selectedStyleId: 'textbook',
  images: [],
  activeChapterId: null,
  processingState: { isGenerating: false, currentStep: '', error: null }
};

// Helper to determine chapter number from ID or index
function resolveChapterNumber(chapter: Chapter, index: number): number {
    const match = chapter.id.match(/chapter-(\d+)/i);
    if (match) return parseInt(match[1], 10);
    return index + 1;
}

export default function EducationGenerator() {
  const [currentStep, setCurrentStep] = useState(0);
  const [state, setState] = useState<EducationState>(MOCK_INITIAL_STATE);
  const [autoAdvance, setAutoAdvance] = useState(false);
  
  // Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ message: string; percent: number }>({ message: '', percent: 0 });

  // Import Modal State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -- Handlers for Step 1: Structure --
  const updateMetadata = (field: string, value: string) => {
    setState(prev => ({ ...prev, metadata: { ...prev.metadata, [field]: value } }));
  };

  const addChapter = () => {
    setState(prev => ({
      ...prev,
      chapters: [...prev.chapters, { 
          id: crypto.randomUUID(), 
          title: 'New Chapter', 
          assertion: { claim: '', scope: '' },
          narrative: { binding: true, text: '' },
          fieldnotes: { binding: false, intent: '', notes: [] },
          constraints: MOCK_INITIAL_STATE.chapters[0].constraints
      }]
    }));
  };

  const updateChapter = (id: string, updates: Partial<Chapter>) => {
    setState(prev => ({
      ...prev,
      chapters: prev.chapters.map(c => c.id === id ? { ...c, ...updates } : c)
    }));
  };

  const updateAssertion = (chapterId: string, field: 'claim' | 'scope', value: string) => {
    setState(prev => ({
        ...prev,
        chapters: prev.chapters.map(c => c.id === chapterId ? { ...c, assertion: { ...c.assertion, [field]: value } } : c)
    }));
  };

  const addFieldnote = (chapterId: string) => {
      setState(prev => ({
          ...prev,
          chapters: prev.chapters.map(c => c.id === chapterId ? {
              ...c,
              fieldnotes: {
                  ...c.fieldnotes,
                  notes: [...c.fieldnotes.notes, { id: crypto.randomUUID(), title: 'New Note', observation: '', type: 'pattern', confidence: 'medium' }]
              }
          } : c)
      }));
  };

  const updateFieldnote = (chapterId: string, noteId: string, field: keyof Fieldnote, value: string) => {
      setState(prev => ({
          ...prev,
          chapters: prev.chapters.map(c => c.id === chapterId ? {
              ...c,
              fieldnotes: {
                  ...c.fieldnotes,
                  notes: c.fieldnotes.notes.map(n => n.id === noteId ? { ...n, [field]: value } : n)
              }
          } : c)
      }));
  };

  const removeFieldnote = (chapterId: string, noteId: string) => {
    setState(prev => ({
        ...prev,
        chapters: prev.chapters.map(c => c.id === chapterId ? {
            ...c,
            fieldnotes: {
                ...c.fieldnotes,
                notes: c.fieldnotes.notes.filter(n => n.id !== noteId)
            }
        } : c)
    }));
  };
  
  const processImport = () => {
    try {
        if (!importText.trim()) return;
        const json = JSON.parse(importText);
        
        // Basic validation
        if (!json.chapters || !Array.isArray(json.chapters)) {
             throw new Error("Invalid format: 'chapters' array is missing.");
        }

        const importedChapters = json.chapters.map((c: any) => {
            let claim = "";
            let scope = "";
            let narrativeText = "";
            let narrativeBinding = true;
            
            // --- Strategy 1: Subsections Schema (Legacy/Syllabus Import) ---
            if (c.subsections && Array.isArray(c.subsections) && c.subsections.length > 0) {
                 const firstSub = c.subsections[0];
                 const firstSubContent = firstSub.content || "";
                 claim = firstSub.title || "";
                 const scopeMatch = firstSubContent.match(/^.*?[.!?](?:\s|$)/);
                 scope = scopeMatch ? scopeMatch[0] : (firstSubContent.substring(0, 150) + "...");
                 narrativeText = c.subsections.map((s: any) => `## ${s.title}\n\n${s.content}`).join('\n\n');
            }

            // --- Strategy 2: Standard Schema ---
            const assertionObj = c.assertion || c.Assertion || {};
            if (assertionObj.claim || assertionObj.Claim) claim = assertionObj.claim || assertionObj.Claim;
            if (assertionObj.scope || assertionObj.Scope) scope = assertionObj.scope || assertionObj.Scope;

            const narrativeObj = c.narrative || c.Narrative || {};
            if (narrativeObj.text || narrativeObj.Text) narrativeText = narrativeObj.text || narrativeObj.Text;
            if (typeof narrativeObj.binding === 'boolean') narrativeBinding = narrativeObj.binding;

            // --- Fieldnotes Extraction ---
            let fieldnotesNotes: any[] = [];
            let fieldnotesBinding = false;
            let fieldnotesIntent = "";

            const fnSource = c.fieldnotes || c.fieldNotes || c.Fieldnotes || c.FieldNotes;
            if (fnSource) {
                if (Array.isArray(fnSource)) {
                    fieldnotesNotes = fnSource;
                } else if (Array.isArray(fnSource.notes)) {
                    fieldnotesNotes = fnSource.notes;
                    fieldnotesBinding = fnSource.binding ?? false;
                    fieldnotesIntent = fnSource.intent || "";
                }
            }

            return {
                id: c.id || crypto.randomUUID(),
                title: c.title || "Untitled",
                assertion: {
                    claim: claim,
                    scope: scope
                },
                narrative: {
                    binding: narrativeBinding,
                    text: narrativeText
                },
                fieldnotes: {
                    binding: fieldnotesBinding,
                    intent: fieldnotesIntent,
                    notes: fieldnotesNotes.map((n: any) => ({
                        id: n.id || crypto.randomUUID(),
                        title: n.title || n.Title || "",
                        observation: n.observation || n.Observation || "",
                        type: n.type || n.Type || "pattern", 
                        confidence: n.confidence || n.Confidence || "medium"
                    }))
                },
                constraints: c.constraints || MOCK_INITIAL_STATE.chapters[0].constraints,
                generatedImage: c.generatedImage
            };
        });

        const newMetadata = {
            ...state.metadata,
            ...json.metadata,
            narrativeMode: json.metadata?.mode || json.metadata?.narrativeMode || state.metadata.narrativeMode || "assertion-bound"
        };

        setState(prev => {
            const mergedChapters = [...prev.chapters];
            
            importedChapters.forEach((imp: any) => {
                const idx = mergedChapters.findIndex(ec => ec.id === imp.id);
                if (idx >= 0) {
                     // Update existing, preserving image if not in import
                     mergedChapters[idx] = {
                         ...imp,
                         generatedImage: imp.generatedImage || mergedChapters[idx].generatedImage
                     };
                } else {
                     // Append new
                     mergedChapters.push(imp);
                }
            });

            return {
                ...prev,
                metadata: newMetadata,
                chapters: mergedChapters
            };
        });

        setShowImportModal(false);
        setImportText('');
        if (currentStep !== 0) setCurrentStep(0);

    } catch (e: any) {
        alert("Import failed: " + e.message);
    }
  };

  // -- Handlers for Generation --
  const handleGenerateChapter = async (chapterId: string) => {
    const chapter = state.chapters.find(c => c.id === chapterId);
    if (!chapter) return;

    // Reset error state and start generation
    setState(prev => ({
      ...prev,
      activeChapterId: chapterId,
      processingState: { isGenerating: true, currentStep: 'Drafting narrative...', error: null }
    }));

    try {
      // 1. Generate Narrative
      const result = await generateChapterContent(
        chapter,
        EDUCATION_STYLES[state.selectedStyleId].systemInstruction,
        {
            courseTitle: state.metadata.title,
            subject: state.metadata.subject,
            targetAudience: state.metadata.targetAudience,
            difficultyLevel: state.metadata.difficultyLevel,
            narrativeMode: state.metadata.narrativeMode
        },
        state.images
      );

      // Save content and update step
      setState(prev => ({
        ...prev,
        processingState: { ...prev.processingState, currentStep: 'Visualizing concepts...' },
        chapters: prev.chapters.map(c => 
          c.id === chapterId 
            ? { 
                ...c, 
                narrative: { ...c.narrative, text: result.narrativeText }
              }
            : c
        )
      }));

      // 2. Generate Image (Graceful Failure)
      let imageUrl = undefined;
      try {
          imageUrl = await generateSectionImage(
              result.visualPrompt + ` Style: ${EDUCATION_STYLES[state.selectedStyleId].name}`
          );
      } catch (imgError) {
          console.warn("Image generation failed, continuing without image.", imgError);
      }

      // Save final state
      setState(prev => ({
        ...prev,
        processingState: { isGenerating: false, currentStep: '', error: null },
        chapters: prev.chapters.map(c => 
          c.id === chapterId 
            ? { 
                ...c, 
                generatedImage: imageUrl
              }
            : c
        )
      }));

    } catch (e: any) {
      console.error("Generation failed:", e);
      setState(prev => ({
        ...prev,
        processingState: { isGenerating: false, currentStep: '', error: e.message || 'Error occurred during generation' }
      }));
    }
  };

  const handleExportPDF = async () => {
      const sectionsToExport: PrintSectionData[] = [];

      state.chapters.forEach((chapter, index) => {
          if (chapter.narrative.text) {
              sectionsToExport.push({
                  bookTitle: state.metadata.title,
                  chapter: chapter,
                  chapterNumber: resolveChapterNumber(chapter, index),
                  styleId: state.selectedStyleId
              });
          }
      });

      if (sectionsToExport.length === 0) {
          alert("No generated content to export. Please generate at least one chapter.");
          return;
      }

      setIsExporting(true);
      setExportProgress({ message: 'Initializing export...', percent: 0 });

      try {
          await exportToPDFViaPrint(sectionsToExport, {
              title: state.metadata.title,
              onProgress: (msg, prog) => {
                  setExportProgress({ 
                      message: msg, 
                      percent: prog ? prog.percentage : 0 
                  });
              }
          });
      } catch (e: any) {
          console.error("Export Error:", e);
          alert("Failed to export PDF: " + e.message);
      } finally {
          setIsExporting(false);
          setExportProgress({ message: '', percent: 0 });
      }
  };

  // Auto Advance Logic
  useEffect(() => {
    if (autoAdvance && !state.processingState.isGenerating && state.activeChapterId) {
       // Stop if there was an error to prevent rapid failure loops
       if (state.processingState.error) {
           setAutoAdvance(false);
           return;
       }

       // Find next chapter that has no content
       let nextChapterId: string | null = null;
       let foundCurrent = false;

       // First pass: Look for the next ungenerated chapter, starting from current
       for (const c of state.chapters) {
         if (c.id === state.activeChapterId) foundCurrent = true;
         
         // If we are at or past the active chapter, and it's empty, pick it.
         // This handles the case where the current active chapter is empty (starting point)
         // or finding the subsequent empty one.
         if (foundCurrent && !c.narrative.text) {
             nextChapterId = c.id;
             break;
         }
       }

       if (nextChapterId) {
         handleGenerateChapter(nextChapterId);
       } else {
         // Second pass: If we reached the end, check from the beginning (wrap around)
         const firstUngenerated = state.chapters.find(c => !c.narrative.text);
         if (firstUngenerated) {
             handleGenerateChapter(firstUngenerated.id);
         } else {
             // All chapters generated
             setAutoAdvance(false);
         }
       }
    }
  }, [state.processingState.isGenerating, state.activeChapterId, autoAdvance, state.chapters, state.processingState.error]);


  // -- Render Helpers --
  const renderStepContent = () => {
    switch(currentStep) {
      case 0: return (
        <div className="bg-white rounded-xl shadow-lg border border-blue-100 animate-in fade-in slide-in-from-right-4 duration-300 overflow-hidden flex flex-col md:flex-row min-h-[600px] max-w-7xl mx-auto">
          {/* Left Pane (Metadata) */}
          <div className="w-full md:w-80 shrink-0 p-6 border-b md:border-b-0 md:border-r border-blue-100 flex flex-col bg-slate-50 overflow-y-auto">
            <h2 className="text-lg font-serif font-bold text-gray-900 mb-6 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-blue-600"/> Book Metadata
            </h2>
            
            <div className="space-y-4 flex-1">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Title</label>
                <input 
                  value={state.metadata.title}
                  onChange={(e) => updateMetadata('title', e.target.value)}
                  className="w-full p-2 bg-white border border-gray-200 rounded focus:ring-2 focus:ring-blue-200 outline-none text-sm font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Subject</label>
                <input 
                  value={state.metadata.subject}
                  onChange={(e) => updateMetadata('subject', e.target.value)}
                  className="w-full p-2 bg-white border border-gray-200 rounded focus:ring-2 focus:ring-blue-200 outline-none text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Narrative Mode</label>
                <input 
                  value={state.metadata.narrativeMode}
                  onChange={(e) => updateMetadata('narrativeMode', e.target.value)}
                  className="w-full p-2 bg-white border border-gray-200 rounded focus:ring-2 focus:ring-blue-200 outline-none text-sm text-gray-600 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Difficulty</label>
                <select 
                    value={state.metadata.difficultyLevel}
                    onChange={(e) => updateMetadata('difficultyLevel', e.target.value)}
                    className="w-full p-2 bg-white border border-gray-200 rounded focus:ring-2 focus:ring-blue-200 outline-none text-sm"
                >
                    <option>Beginner</option>
                    <option>Intermediate</option>
                    <option>Advanced</option>
                    <option>Expert</option>
                </select>
              </div>
              <div>
                 <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Notes</label>
                 <textarea 
                    value={state.metadata.notes}
                    onChange={(e) => updateMetadata('notes', e.target.value)}
                    rows={4}
                    className="w-full p-2 bg-white border border-gray-200 rounded focus:ring-2 focus:ring-blue-200 outline-none text-xs"
                 />
              </div>
            </div>
            
            <div className="mt-8 pt-6 border-t border-gray-200">
                 <Button onClick={() => setShowImportModal(true)} size="sm" variant="outline" className="w-full"><Upload className="w-4 h-4 mr-2"/> Import JSON</Button>
            </div>
          </div>

          {/* Right Pane (Chapters) */}
          <div className="flex-1 bg-white p-8 flex flex-col overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold font-serif text-gray-900">Chapters & Assertions</h2>
              <Button onClick={addChapter} size="sm" variant="primary"><Plus className="w-4 h-4 mr-2"/> Add Chapter</Button>
            </div>
            
            <div className="space-y-8">
              {state.chapters.map((chapter, cIdx) => (
                <div key={chapter.id} className="border border-gray-200 rounded-lg shadow-sm overflow-hidden transition-all hover:shadow-md">
                    {/* Chapter Header */}
                  <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center gap-4">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">CH {resolveChapterNumber(chapter, cIdx)}</span>
                    <input 
                      value={chapter.title}
                      className="bg-transparent font-serif font-bold text-xl text-gray-900 focus:outline-none flex-1 placeholder:text-gray-300"
                      placeholder="Chapter Title"
                      onChange={(e) => updateChapter(chapter.id, { title: e.target.value })}
                    />
                    <button className="text-gray-400 hover:text-red-500 transition-colors">
                        <Trash2 className="w-4 h-4" onClick={() => setState(p => ({...p, chapters: p.chapters.filter(c => c.id !== chapter.id)}))} />
                    </button>
                  </div>
                  
                  {/* Assertion Section */}
                  <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className="space-y-4">
                          <div className="flex items-center gap-2 mb-2">
                             <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                             <span className="text-xs font-bold uppercase tracking-widest text-blue-600">Assertion (Binding)</span>
                          </div>
                          
                          <div>
                              <label className="block text-xs font-semibold text-gray-500 mb-1">Claim</label>
                              <textarea
                                value={chapter.assertion.claim}
                                onChange={(e) => updateAssertion(chapter.id, 'claim', e.target.value)}
                                className="w-full p-3 bg-blue-50/30 border border-blue-100 rounded-lg focus:ring-1 focus:ring-blue-300 outline-none text-sm font-medium text-gray-800 min-h-[80px]"
                                placeholder="The single, falsifiable statement this chapter exists to establish..."
                              />
                          </div>
                          <div>
                              <label className="block text-xs font-semibold text-gray-500 mb-1">Scope</label>
                              <textarea
                                value={chapter.assertion.scope}
                                onChange={(e) => updateAssertion(chapter.id, 'scope', e.target.value)}
                                className="w-full p-3 bg-white border border-gray-200 rounded-lg focus:ring-1 focus:ring-gray-300 outline-none text-xs text-gray-600 min-h-[60px]"
                                placeholder="What this claim covers and what it explicitly does not..."
                              />
                          </div>
                      </div>

                      {/* Fieldnotes Section */}
                      <div className="space-y-4 bg-gray-50/50 p-4 rounded-lg border border-gray-100">
                           <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full bg-amber-500"></div>
                                    <span className="text-xs font-bold uppercase tracking-widest text-amber-600">Fieldnotes (Observational)</span>
                                </div>
                                <button onClick={() => addFieldnote(chapter.id)} className="text-xs flex items-center gap-1 text-gray-500 hover:text-gray-900 font-medium">
                                    <Plus className="w-3 h-3" /> Add Note
                                </button>
                           </div>

                           <div className="space-y-3">
                               {chapter.fieldnotes.notes.map(note => (
                                   <div key={note.id} className="bg-white p-3 rounded border border-gray-200 shadow-sm text-sm group relative">
                                        <div className="flex gap-2 mb-2">
                                            <input 
                                                value={note.title}
                                                onChange={(e) => updateFieldnote(chapter.id, note.id, 'title', e.target.value)}
                                                className="font-bold text-gray-800 bg-transparent focus:outline-none w-full"
                                                placeholder="Note Title"
                                            />
                                            <select 
                                                value={note.type}
                                                onChange={(e) => updateFieldnote(chapter.id, note.id, 'type', e.target.value)}
                                                className="text-[10px] bg-gray-100 rounded px-1 uppercase font-bold text-gray-500 outline-none"
                                            >
                                                <option value="pattern">Pattern</option>
                                                <option value="failure-mode">Failure Mode</option>
                                                <option value="anomaly">Anomaly</option>
                                            </select>
                                        </div>
                                        <textarea 
                                            value={note.observation}
                                            onChange={(e) => updateFieldnote(chapter.id, note.id, 'observation', e.target.value)}
                                            className="w-full text-xs text-gray-600 bg-transparent focus:outline-none resize-none"
                                            rows={2}
                                            placeholder="Observation..."
                                        />
                                        <button 
                                            onClick={() => removeFieldnote(chapter.id, note.id)}
                                            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500 transition-opacity"
                                        >
                                            <Trash2 className="w-3 h-3" />
                                        </button>
                                   </div>
                               ))}
                               {chapter.fieldnotes.notes.length === 0 && (
                                   <div className="text-center py-4 text-xs text-gray-400 italic">No fieldnotes added.</div>
                               )}
                           </div>
                      </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
      case 1: return (
        <div className="bg-white p-8 rounded-xl shadow-sm border border-blue-100 animate-in fade-in slide-in-from-right-4 duration-300 max-w-5xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-serif font-bold text-gray-900 mb-2">Narrative Style</h2>
            <p className="text-slate-500">Choose the voice and structure for the binding narrative.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {(Object.entries(EDUCATION_STYLES) as [EducationStyleId, typeof EDUCATION_STYLES.textbook][]).map(([id, style]) => (
              <div 
                key={id}
                onClick={() => setState(prev => ({ ...prev, selectedStyleId: id }))}
                className={`cursor-pointer p-6 rounded-xl border-2 transition-all duration-200 hover:scale-[1.02] ${state.selectedStyleId === id ? 'border-blue-500 bg-blue-50 shadow-md' : 'border-gray-100 hover:border-blue-200 hover:bg-slate-50'}`}
              >
                <div className={`h-32 rounded-lg mb-6 ${style.color} flex items-center justify-center`}>
                    <Layers className="w-10 h-10 opacity-60 text-current"/>
                </div>
                <h3 className="font-bold text-lg mb-2 text-gray-900">{style.name}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{style.description}</p>
              </div>
            ))}
          </div>
        </div>
      );
      case 2: return (
        <div className="bg-white p-8 rounded-xl shadow-sm border border-blue-100 animate-in fade-in slide-in-from-right-4 duration-300 max-w-4xl mx-auto">
            <div className="text-center mb-8">
                <h2 className="text-2xl font-serif font-bold text-gray-900">Reference Materials</h2>
                <p className="text-slate-500 mt-2">Upload diagrams, charts, or source material to ground the AI.</p>
            </div>

            <div className="border-2 border-dashed border-gray-300 rounded-xl h-64 flex flex-col items-center justify-center text-gray-400 cursor-pointer hover:bg-gray-50 transition-colors relative mb-8">
                <input 
                    type="file" 
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                        if (e.target.files) {
                            const files = Array.from(e.target.files);
                            files.forEach(file => {
                                const reader = new FileReader();
                                reader.onloadend = () => {
                                    setState(prev => ({ ...prev, images: [...prev.images, reader.result as string] }));
                                };
                                reader.readAsDataURL(file as Blob);
                            });
                        }
                    }}
                />
                <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4 text-blue-500">
                    <Upload className="w-8 h-8" />
                </div>
                <p className="font-medium text-gray-900">Click to upload or drag and drop</p>
                <p className="text-sm text-gray-500 mt-1">SVG, PNG, JPG (max. 5MB)</p>
            </div>

            {state.images.length > 0 && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {state.images.map((img, i) => (
                        <div key={i} className="relative group aspect-square rounded-lg overflow-hidden shadow-sm border border-gray-200">
                            <img src={img} className="w-full h-full object-cover" />
                            <button 
                                onClick={() => setState(prev => ({ ...prev, images: prev.images.filter((_, idx) => idx !== i)}))}
                                className="absolute top-2 right-2 bg-white text-red-500 rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm hover:bg-red-50"
                            >
                                <Trash2 className="w-4 h-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
      );
      case 3: return (
        <div className="max-w-[1600px] mx-auto animate-in zoom-in-95 duration-500 h-[calc(100vh-140px)] flex gap-6">
          {/* Sidebar */}
          <div className="w-80 shrink-0 bg-white rounded-xl shadow-lg border border-gray-100 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-100 bg-blue-50">
                <h3 className="font-bold text-blue-900">Production Queue</h3>
                <div className="flex items-center gap-2 mt-3">
                    <Button 
                        size="sm" 
                        variant={autoAdvance ? 'danger' : 'primary'} 
                        className="w-full shadow-sm"
                        onClick={() => {
                            if (autoAdvance) setAutoAdvance(false);
                            else {
                                setAutoAdvance(true);
                                // Find first ungenerated content starting from current selection to be intuitive
                                // Or if none found, start from top.
                                let nextId = state.activeChapterId && state.chapters.find(c => c.id === state.activeChapterId && !c.narrative.text) 
                                    ? state.activeChapterId 
                                    : state.chapters.find(c => !c.narrative.text)?.id;

                                if (nextId) handleGenerateChapter(nextId);
                            }
                        }}
                    >
                        {autoAdvance ? 'Pause Auto-Gen' : 'Generate All'}
                    </Button>
                </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-2 space-y-2 custom-scrollbar">
                {state.chapters.map((chapter, cIdx) => {
                    const isGenerating = state.activeChapterId === chapter.id && state.processingState.isGenerating;
                    const isDone = !!chapter.narrative.text;
                    const isActive = state.activeChapterId === chapter.id;
                    const chapterNum = resolveChapterNumber(chapter, cIdx);

                    return (
                        <button
                            key={chapter.id}
                            onClick={() => setState(prev => ({ ...prev, activeChapterId: chapter.id }))}
                            className={`w-full text-left p-3 rounded-lg text-sm transition-all flex flex-col gap-1 group ${isActive ? 'bg-blue-600 text-white shadow-md' : 'hover:bg-gray-100 border border-transparent hover:border-gray-200'}`}
                        >
                            <div className="flex items-center justify-between w-full">
                                <span className={`text-[10px] font-bold uppercase tracking-wider ${isActive ? 'text-blue-200' : 'text-gray-400'}`}>Chapter {chapterNum}</span>
                                {isGenerating ? <Loader2 className={`w-3 h-3 animate-spin ${isActive ? 'text-blue-200' : 'text-blue-500'}`} /> : 
                                 isDone ? <CheckCircle2 className={`w-3 h-3 ${isActive ? 'text-blue-200' : 'text-green-500'}`} /> :
                                 <div className={`w-3 h-3 rounded-full border-2 ${isActive ? 'border-blue-400' : 'border-gray-200'}`} />}
                            </div>
                            <div className={`font-semibold truncate w-full ${isActive ? 'text-white' : 'text-gray-800'}`}>
                                {chapter.title}
                            </div>
                        </button>
                    );
                })}
            </div>
          </div>

          {/* Preview Area */}
          <div className="flex-1 bg-gray-100 rounded-xl border border-gray-200 overflow-hidden flex flex-col relative shadow-inner">
            {/* Toolbar */}
            <div className="bg-white p-4 border-b border-gray-200 flex items-center justify-between shrink-0 shadow-sm z-10">
                <div className="flex items-center gap-2">
                     <span className="text-sm font-bold text-gray-500 uppercase tracking-wider">Preview</span>
                </div>
                <div className="flex gap-2">
                     <Button 
                        variant="secondary" 
                        size="sm"
                        disabled={state.processingState.isGenerating || !state.activeChapterId || !state.chapters.find(c => c.id === state.activeChapterId)?.narrative.text}
                        onClick={() => {
                            if (state.activeChapterId) handleGenerateChapter(state.activeChapterId);
                        }}
                     >
                        <RefreshCw className={`w-3 h-3 mr-2 ${state.processingState.isGenerating ? 'animate-spin' : ''}`} /> Regenerate
                     </Button>
                     <Button size="sm" onClick={handleExportPDF} isLoading={isExporting}>
                        <Download className="w-3 h-3 mr-2" /> Export Book (PDF)
                     </Button>
                </div>
            </div>

            {/* Viewport */}
            <div className="flex-1 overflow-y-auto p-8 flex justify-center custom-scrollbar bg-slate-100">
                {state.activeChapterId ? (
                    (() => {
                        const chapter = state.chapters.find(c => c.id === state.activeChapterId);
                        if (!chapter) return null;

                        // Case 1: Error State
                        if (state.processingState.error && state.activeChapterId === chapter.id) {
                            return (
                                <div className="flex flex-col items-center justify-center h-full text-red-600">
                                    <div className="bg-red-50 p-6 rounded-full mb-6">
                                        <AlertCircle className="w-12 h-12 text-red-500"/>
                                    </div>
                                    <h3 className="text-xl font-bold mb-2">Generation Failed</h3>
                                    <p className="text-slate-500 max-w-sm text-center mb-6">{state.processingState.error}</p>
                                    <Button onClick={() => handleGenerateChapter(chapter.id)} variant="danger">Retry Generation</Button>
                                </div>
                            );
                        }

                        // Case 2: Full Loading State (Text not ready)
                        if (state.processingState.isGenerating && state.activeChapterId === chapter.id && !chapter.narrative.text) {
                            return (
                                <div className="flex flex-col items-center justify-center h-full text-blue-600">
                                    <div className="bg-blue-50 p-8 rounded-full mb-6 animate-pulse">
                                        <Loader2 className="w-12 h-12 animate-spin text-blue-500"/>
                                    </div>
                                    <h3 className="text-xl font-bold mb-2">{state.processingState.currentStep}</h3>
                                    <p className="text-slate-500">Consulting {state.selectedStyleId} expert...</p>
                                </div>
                            );
                        }

                        // Case 3: Result View (Text ready, Image might be loading)
                        if (chapter.narrative.text) {
                            const cIdx = state.chapters.findIndex(c => c.id === state.activeChapterId);
                            const isGeneratingThis = state.processingState.isGenerating && state.activeChapterId === chapter.id;
                            const chapterNum = resolveChapterNumber(chapter, cIdx);

                            return (
                                <div className="scale-[0.9] origin-top">
                                    <LessonRenderer 
                                        data={chapter} 
                                        moduleTitle={state.metadata.title}
                                        sectionNumber={chapterNum}
                                        styleId={state.selectedStyleId}
                                        isPdfExport={false}
                                        isImageGenerating={isGeneratingThis && state.processingState.currentStep.includes("Visualizing")}
                                    />
                                </div>
                            );
                        }
                        
                        // Case 4: Empty State
                        return (
                             <div className="flex flex-col items-center justify-center h-full text-gray-400">
                                <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mb-6 shadow-sm">
                                    <FileText className="w-10 h-10 text-gray-300"/>
                                </div>
                                <h3 className="text-lg font-medium text-gray-900 mb-2">Ready to Produce</h3>
                                <p className="text-sm text-gray-500 mb-6 max-w-xs text-center">
                                    Assertion defined. Fieldnotes ready. <br/>
                                    Click below to generate the narrative.
                                </p>
                                <Button onClick={() => handleGenerateChapter(chapter.id)} isLoading={state.processingState.isGenerating && state.activeChapterId === chapter.id}>Generate Narrative</Button>
                            </div>
                        );

                    })()
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-gray-400">
                        <p>Select a chapter from the sidebar to preview</p>
                    </div>
                )}
            </div>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-50 no-print backdrop-blur-md bg-white/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="bg-gray-900 text-white p-1.5 rounded-lg shadow-sm">
                  <BookOpen className="h-5 w-5" />
              </div>
              <span className="text-lg font-bold font-serif text-gray-900 tracking-tight">Manual Producer</span>
            </div>
            
            {/* Step Indicator */}
            {currentStep < 3 && (
                <div className="hidden md:flex items-center">
                    <div className="flex items-center relative">
                        <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-gray-100 -z-10 w-full transform -translate-y-1/2"></div>
                        
                        {STEPS.map((step, idx) => {
                            const isActive = currentStep === idx;
                            const isCompleted = currentStep > idx;
                            
                            return (
                                <div key={step.id} className="flex items-center px-4">
                                    <div className={`
                                        flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold border-2 transition-all duration-300
                                        ${isActive ? 'bg-blue-600 border-blue-600 text-white shadow-blue-200 shadow-lg scale-110' : 
                                          isCompleted ? 'bg-emerald-500 border-emerald-500 text-white' : 
                                          'bg-white border-gray-200 text-gray-400'}
                                    `}>
                                        {isCompleted ? <Check className="w-4 h-4" /> : idx + 1}
                                    </div>
                                    <span className={`ml-2 text-xs font-bold uppercase tracking-wider ${isActive ? 'text-blue-900' : 'text-gray-400'}`}>
                                        {step.label}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            
            <div className="flex items-center space-x-4">
               {state.processingState.isGenerating && (
                   <span className="text-sm text-blue-600 font-bold bg-blue-50 px-3 py-1 rounded-full animate-pulse flex items-center">
                       <Loader2 className="w-3 h-3 mr-2 animate-spin"/> Processing
                   </span>
               )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-8 no-print min-h-[calc(100vh-64px)] flex flex-col">
        {renderStepContent()}
        
        {/* Navigation Footer */}
        {currentStep < 3 && (
            <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 p-4 shadow-lg z-40">
                <div className="max-w-7xl mx-auto flex justify-between items-center">
                    <Button 
                        variant="ghost" 
                        disabled={currentStep === 0}
                        onClick={() => setCurrentStep(prev => prev - 1)}
                    >
                        Back
                    </Button>
                    <div className="flex gap-2">
                        <span className="text-xs font-bold uppercase tracking-widest text-gray-400 self-center hidden sm:block">Step {currentStep + 1} of 4</span>
                    </div>
                    <Button 
                        onClick={() => setCurrentStep(prev => prev + 1)}
                        className="shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all"
                    >
                        Next Step <ChevronRight className="w-4 h-4 ml-2"/>
                    </Button>
                </div>
            </div>
        )}
      </main>

      {/* Export Progress Overlay */}
      {isExporting && (
        <div className="fixed inset-0 z-[200] bg-white/95 flex flex-col items-center justify-center backdrop-blur-sm animate-in fade-in duration-300">
            <div className="w-full max-w-md p-6 bg-white rounded-2xl shadow-2xl border border-blue-100 text-center relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1.5 bg-blue-50">
                    <div 
                        className="h-full bg-blue-600 transition-all duration-300 ease-out"
                        style={{ width: `${exportProgress.percent}%` }}
                    />
                </div>
                
                <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Printer className="w-8 h-8 text-blue-600 animate-pulse" />
                </div>
                
                <h3 className="text-xl font-bold text-gray-900 mb-2">Generating Manual</h3>
                <p className="text-gray-500 mb-6 font-medium">{exportProgress.message}</p>
                
                {exportProgress.percent >= 99 && (
                    <div className="bg-amber-50 text-amber-800 text-xs p-3 rounded-lg flex items-start text-left gap-2 mb-2">
                         <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                         <div>
                             <strong>Tip:</strong> In the print dialog, uncheck "Headers and footers" for the best result.
                         </div>
                    </div>
                )}
            </div>
        </div>
      )}
      
      {/* Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full flex flex-col max-h-[80vh] animate-in zoom-in-95 duration-200">
                <div className="p-6 border-b border-gray-200 flex justify-between items-center rounded-t-xl bg-gray-50">
                    <h3 className="font-bold text-lg text-gray-900 flex items-center">
                        <div className="bg-blue-100 p-2 rounded-lg mr-3 text-blue-600">
                            <Upload className="w-5 h-5"/>
                        </div>
                        Import Manual Config
                    </h3>
                    <button onClick={() => setShowImportModal(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                        <X className="w-6 h-6"/>
                    </button>
                </div>
                
                <div className="p-8 flex-1 overflow-y-auto">
                    <div className="mb-6 bg-blue-50 text-blue-800 text-sm p-4 rounded-lg border border-blue-100 leading-relaxed">
                        <div className="flex justify-between items-start mb-2">
                            <strong className="block text-blue-900">Instructions:</strong>
                            <button 
                                onClick={() => setImportText(EXAMPLE_JSON_TEMPLATE)}
                                className="text-xs flex items-center gap-1 bg-white border border-blue-200 px-2 py-1 rounded hover:bg-blue-50 text-blue-700 font-bold transition-colors"
                            >
                                <Copy className="w-3 h-3"/> Paste Example Template
                            </button>
                        </div>
                        Paste a valid JSON object matching the Manual Producer schema.
                    </div>
                    
                    <textarea 
                        className="w-full h-64 border border-gray-300 rounded-lg p-4 font-mono text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none shadow-inner bg-slate-50"
                        placeholder="Paste JSON here..."
                        value={importText}
                        onChange={(e) => setImportText(e.target.value)}
                    />
                </div>

                <div className="p-6 border-t border-gray-200 bg-gray-50 rounded-b-xl flex justify-between items-center">
                    <div>
                        <input 
                            type="file" 
                            accept=".json" 
                            className="hidden" 
                            ref={fileInputRef}
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                    const reader = new FileReader();
                                    reader.onload = (ev) => setImportText(ev.target?.result as string || '');
                                    reader.readAsText(file);
                                }
                            }}
                        />
                        <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                            Load from File
                        </Button>
                    </div>
                    <div className="flex gap-3">
                        <Button variant="ghost" onClick={() => setShowImportModal(false)}>Cancel</Button>
                        <Button onClick={processImport} className="shadow-md">Import Config</Button>
                    </div>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}
