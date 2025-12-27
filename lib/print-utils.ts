import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LessonRenderer } from '../components/education/LessonRenderer';
import { Chapter, EducationStyleId } from '../types';
// @ts-ignore
import html2pdf from 'html2pdf.js';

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
  // html2pdf pagebreak config
  sectionContainer.style.pageBreakAfter = 'always'; 
  return sectionContainer;
};

const injectPrintStyles = () => {
    if (document.getElementById('print-pdf-styles')) return;

    const style = document.createElement('style');
    style.id = 'print-pdf-styles';
    style.textContent = `
        /* PDF Generation Styles */
        
        #print-pdf-container {
            position: absolute;
            top: 0;
            left: -9999px;
            /* Explicitly set 6in width for the source container to match 6x9 target */
            width: 6in; 
            z-index: -9999;
            background: white;
        }

        .education-page {
          font-family: "Georgia", "Times New Roman", "Times", serif;
          font-size: 11pt;
          line-height: 1.5;
          color: #1a1a1a;
          text-rendering: optimizeLegibility;
          -webkit-font-smoothing: antialiased;
        }
        
        /* 
           Simulate the PDF page dimensions in the DOM.
           Target: 6x9 inches.
           Margin: 0.75in.
           We handle margin via padding here to ensure html2canvas captures it nicely.
        */
        .print-page {
           box-sizing: border-box;
           width: 6in;
           min-height: 9in;
           padding: 0.75in; 
           background: white;
           position: relative;
           overflow: hidden; /* Ensure content doesn't spill out */
        }

        .break-inside-avoid {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }
        
        * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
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
        document.body.appendChild(printContainer);

        options.onProgress("Preparing layout...", { current: 0, total: sections.length, percentage: 0 });

        // Render all chapters into the DOM
        for (let i = 0; i < sections.length; i++) {
            const sectionData = sections[i];
            const sectionEl = createSectionElement(sectionData, i);
            printContainer.appendChild(sectionEl);

            try {
                const root = await renderSection(sectionEl, sectionData);
                reactRoots.push({ root, container: sectionEl });
            } catch (e) {
                console.error("Render failed for section " + i, e);
            }

            options.onProgress(`Rendering page ${i+1} of ${sections.length}...`, { 
                current: i + 1, 
                total: sections.length, 
                percentage: Math.round(((i + 1) / sections.length) * 50)
            });
            
            await new Promise(r => setTimeout(r, 50));
        }

        options.onProgress("Finalizing images and layout...", { current: sections.length, total: sections.length, percentage: 60 });
        await waitForContentReady();
        
        // Ensure fonts and layout settle
        await new Promise(r => setTimeout(r, 500));

        options.onProgress("Generating PDF...", { current: sections.length, total: sections.length, percentage: 80 });

        const filename = `${options.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.pdf`;

        const opt = {
            margin: 0, // We handle margins via CSS padding in the container to ensure WYSIWYG
            filename: filename,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { 
                scale: 2, // Higher scale for better text quality
                useCORS: true, 
                logging: false,
                letterRendering: true 
            },
            jsPDF: { 
                unit: 'in', 
                format: [6, 9], 
                orientation: 'portrait' 
            },
            pagebreak: { 
                mode: ['css', 'legacy'],
                avoid: '.break-inside-avoid'
            }
        };

        // Trigger the download
        await html2pdf().set(opt).from(printContainer).save();

        options.onProgress("Done!", { current: sections.length, total: sections.length, percentage: 100 });
        
        // Short delay before cleanup
        setTimeout(cleanup, 1000);

    } catch (e) {
        console.error("Export failed", e);
        cleanup();
        throw e;
    }
};
