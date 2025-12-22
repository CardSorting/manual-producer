import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LessonRenderer } from '../components/education/LessonRenderer';
import { Chapter, EducationStyleId } from '../types';

export interface PrintSectionData {
  bookTitle: string;
  chapter: Chapter;
  chapterNumber: number;
  styleId: EducationStyleId;
}

export interface PrintExportOptions {
  title: string;
  onProgress: (msg: string, progress?: { current: number; total: number; percentage: number }) => void;
}

// Internal state for the print service
let printContainer: HTMLElement | null = null;
let reactRoots: Array<{ root: Root; container: HTMLElement }> = [];
let renderTimeouts: ReturnType<typeof setTimeout>[] = [];

const createSectionElement = (data: PrintSectionData, index: number): HTMLElement => {
  const sectionContainer = document.createElement('div');
  sectionContainer.className = 'print-page education-page';
  sectionContainer.setAttribute('data-book-title', data.bookTitle);
  sectionContainer.setAttribute('data-chapter-title', data.chapter.title);
  sectionContainer.setAttribute('data-index', index.toString());
  sectionContainer.style.breakAfter = 'page';
  sectionContainer.style.pageBreakAfter = 'always';
  return sectionContainer;
};

const injectPrintStyles = () => {
    if (document.getElementById('print-pdf-styles')) return;

    const style = document.createElement('style');
    style.id = 'print-pdf-styles';
    style.textContent = `
      @media print {
        @page {
          size: A4 portrait;
          margin: 15mm;
        }
        
        html, body {
          height: auto;
          margin: 0;
          padding: 0;
          background: white;
        }

        .break-inside-avoid {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }
        
        body, .education-page {
          font-family: "Georgia", "Times New Roman", "Times", serif;
          font-size: 11pt;
          line-height: 1.5;
          color: #1a1a1a;
          text-rendering: optimizeLegibility;
          -webkit-font-smoothing: antialiased;
        }
        
        * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        
        .print-page {
           display: block !important;
           width: 100% !important;
           height: auto !important;
           overflow: visible !important;
           margin-bottom: 0;
        }

        body > *:not(#print-pdf-container) {
          display: none !important;
        }
        
        #print-pdf-container {
            position: relative !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            display: block !important;
        }
      }
      
      @media screen {
        #print-pdf-container {
          position: fixed;
          transform: translateX(-9999px);
          top: 0;
          left: 0;
          width: 210mm;
          min-height: 100vh;
          z-index: -9999;
          background: white;
        }
      }
    `;
    document.head.appendChild(style);
};

const renderSection = async (
  container: HTMLElement,
  data: PrintSectionData
): Promise<Root> => {
  const root = createRoot(container);
  
  root.render(
    React.createElement(LessonRenderer, {
      data: data.chapter,
      moduleTitle: data.bookTitle,
      sectionNumber: data.chapterNumber,
      styleId: data.styleId,
      isPdfExport: true
    })
  );
  
  await new Promise(resolve => setTimeout(resolve, 300));
  return root;
};

const waitForContentReady = async (): Promise<void> => {
    if (!printContainer) return;

    return new Promise((resolve) => {
        const overallTimeout = setTimeout(() => {
            console.warn("Content wait timed out, proceeding...");
            resolve();
        }, 15000);
        renderTimeouts.push(overallTimeout);

        const images = Array.from(printContainer!.querySelectorAll('img'));
        
        if (images.length === 0) {
            clearTimeout(overallTimeout);
            resolve();
            return;
        }

        let loaded = 0;
        let hasResolved = false;

        const checkDone = () => {
            loaded++;
            if (loaded >= images.length && !hasResolved) {
                hasResolved = true;
                clearTimeout(overallTimeout);
                resolve();
            }
        };

        images.forEach(img => {
            if (img.complete && img.naturalWidth > 0) {
                checkDone();
            } else {
                img.addEventListener('load', checkDone, { once: true });
                img.addEventListener('error', checkDone, { once: true });
            }
        });
    });
};

const cleanup = () => {
    renderTimeouts.forEach(t => clearTimeout(t));
    renderTimeouts = [];

    for (let i = reactRoots.length - 1; i >= 0; i--) {
        const { root, container } = reactRoots[i];
        try {
             root.unmount();
             if (container.parentNode) container.parentNode.removeChild(container);
        } catch (e) {
            console.warn('Cleanup error during unmount', e);
        }
    }
    reactRoots = [];

    if (printContainer && printContainer.parentNode) {
        printContainer.parentNode.removeChild(printContainer);
    }
    printContainer = null;

    const style = document.getElementById('print-pdf-styles');
    if (style) style.remove();
    
    Array.from(document.body.children).forEach((child) => {
        if (child.id !== 'print-pdf-container') {
             (child as HTMLElement).style.display = '';
        }
    });
};

export const exportToPDFViaPrint = async (
  sections: PrintSectionData[],
  options: PrintExportOptions
) => {
    cleanup();

    try {
        injectPrintStyles();

        printContainer = document.createElement('div');
        printContainer.id = 'print-pdf-container';
        
        Array.from(document.body.children).forEach((child) => {
            if (child.id !== 'print-pdf-container') {
                (child as HTMLElement).style.display = 'none';
            }
        });

        document.body.appendChild(printContainer);

        const docWrapper = document.createElement('div');
        docWrapper.className = 'print-document';
        printContainer.appendChild(docWrapper);

        options.onProgress("Preparing layout...", { current: 0, total: sections.length, percentage: 0 });

        for (let i = 0; i < sections.length; i++) {
            const sectionData = sections[i];
            const sectionEl = createSectionElement(sectionData, i);
            docWrapper.appendChild(sectionEl);

            try {
                const root = await renderSection(sectionEl, sectionData);
                reactRoots.push({ root, container: sectionEl });
            } catch (e) {
                console.error("Render failed for section " + i, e);
            }

            options.onProgress(`Rendering page ${i+1} of ${sections.length}...`, { 
                current: i + 1, 
                total: sections.length, 
                percentage: Math.round(((i + 1) / sections.length) * 80)
            });
            
            await new Promise(r => setTimeout(r, 50));
        }

        options.onProgress("Finalizing images and layout...");
        await waitForContentReady();
        
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

        options.onProgress("Opening print dialog...");
        await new Promise(r => setTimeout(r, 500));
        
        window.print();
        setTimeout(cleanup, 1000);

    } catch (e) {
        console.error("Export failed", e);
        cleanup();
        throw e;
    }
};
