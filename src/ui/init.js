// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 13: INITIALIZATION & EVENT BINDING
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

function init() {
    cpu.reset();
    buildRegisterTable();
    populateExamples();

    // Load first example
    const editor = document.getElementById('code-editor');
    editor.value = EXAMPLES[0].code;

    // Editor events
    editor.addEventListener('input', () => {
        updateSyntaxHighlight();
        updateGutter();
    });

    const editorScroll = document.getElementById('editor-scroll');
    editorScroll.addEventListener('scroll', () => {
        const gutter = document.getElementById('line-gutter');
        gutter.scrollTop = editorScroll.scrollTop;
    });

    // Tab key support in editor
    editor.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            editor.value = editor.value.substring(0, start) + '        ' + editor.value.substring(end);
            editor.selectionStart = editor.selectionEnd = start + 8;
            updateSyntaxHighlight();
            updateGutter();
        }
    });

    // Toolbar buttons
    document.getElementById('btn-assemble').addEventListener('click', vmAssemble);
    document.getElementById('btn-step').addEventListener('click', vmStep);
    document.getElementById('btn-run').addEventListener('click', vmRun);
    document.getElementById('btn-pause').addEventListener('click', vmPause);
    document.getElementById('btn-reset').addEventListener('click', () => {
        vmReset();
        if (vmState.assembled) {
            // Re-assemble to restore memory
            vmAssemble();
        }
    });

    // Speed slider
    document.getElementById('speed-slider').addEventListener('input', () => {
        if (vmState.running && vmState.runTimer) {
            clearInterval(vmState.runTimer);
            const speed = getSpeed();
            vmState.runTimer = setInterval(() => {
                if (!vmStep() || vmState.halted || !vmState.running) {
                    clearInterval(vmState.runTimer);
                    vmState.runTimer = null;
                    vmState.running = false;
                    updateRunButtons();
                }
            }, speed);
        }
    });

    // Register format buttons
    document.querySelectorAll('#register-panel .controls button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#register-panel .controls button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            regFormat = btn.dataset.fmt;
            updateRegisters();
        });
    });

    // Example dropdown
    document.getElementById('example-dropdown').addEventListener('change', (e) => {
        const idx = parseInt(e.target.value);
        if (!isNaN(idx)) loadExample(idx);
    });

    // Memory jump
    document.getElementById('mem-jump-input').addEventListener('change', (e) => {
        jumpMemory(e.target.value);
    });
    document.getElementById('mem-jump-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') jumpMemory(e.target.value);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.key === 'F10') {
            e.preventDefault();
            vmStep();
        } else if (e.key === 'F5' && !e.shiftKey) {
            e.preventDefault();
            if (vmState.running) vmPause();
            else vmRun();
        } else if (e.key === 'F5' && e.shiftKey) {
            e.preventDefault();
            vmReset();
            if (vmState.assembled) vmAssemble();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            vmPause();
        } else if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            vmAssemble();
        }
    });

    // Initial UI
    updateSyntaxHighlight();
    updateGutter();
    updateMemoryView();
    updatePipeline();
    enableControls(false);

    consoleOutput('ARM VM v1.0 — Educational ARM Assembly Simulator', 'info');
    consoleOutput('Write ARM assembly in the editor, then click Assemble (Ctrl+Enter)', 'info');
    consoleOutput('Use Step (F10) to execute one instruction at a time, or Run (F5) for continuous execution', 'info');
    consoleOutput('Click line numbers to set breakpoints. Hover over registers and flags for tooltips.', 'info');
    consoleOutput('Supported SWI: 0=PrintInt, 1=PrintChar, 2=PrintStr, 3=ReadInt, 4=Halt', 'info');
    consoleOutput('', 'info');
}

// Start when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
