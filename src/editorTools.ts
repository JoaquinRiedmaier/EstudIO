import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Editor } from "@tiptap/core";
import { createSearchRegex } from "@tiptap/extension-find-and-replace";
import type { TableOfContentDataItem } from "@tiptap/extension-table-of-contents";
import { marked } from "marked";

export interface EditorToolsContext {
  getEditor: () => Editor | null;
  getCurrentEditPath: () => string;
  isEditorViewActive: () => boolean;
  showToast: (message: string, type?: "success" | "error") => void;
}

const TOC_STORAGE_KEY = "estudio.tocOpen";
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i;
const MARKDOWN_EXT_RE = /\.(md|markdown)$/i;
const TEXT_EXT_RE = /\.txt$/i;

const ALIGN_ICONS: Record<"left" | "center" | "right" | "justify", string> = {
  left: `<line x1="21" y1="6" x2="3" y2="6" /><line x1="15" y1="12" x2="3" y2="12" /><line x1="17" y1="18" x2="3" y2="18" />`,
  center: `<line x1="21" y1="6" x2="3" y2="6" /><line x1="17" y1="12" x2="7" y2="12" /><line x1="19" y1="18" x2="5" y2="18" />`,
  right: `<line x1="21" y1="6" x2="3" y2="6" /><line x1="21" y1="12" x2="9" y2="12" /><line x1="21" y1="18" x2="7" y2="18" />`,
  justify: `<line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />`,
};

function getParentDir(filePath: string): string {
  const lastSlash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return lastSlash !== -1 ? filePath.substring(0, lastSlash) : "";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
}

/**
 * Rasteriza una imagen (p. ej. SVG o formatos exóticos) a PNG Base64 sin prefijo
 * para que `paste_imagen` en el backend pueda almacenarla en `.recursos/`.
 */
function rasterizeDataUrlToPngBase64(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = document.createElement("img");
    img.onload = () => {
      const width = img.naturalWidth || 640;
      const height = img.naturalHeight || 480;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("No se pudo crear contexto 2D"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const pngUrl = canvas.toDataURL("image/png");
      const commaIdx = pngUrl.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Data URL PNG inválida"));
        return;
      }
      resolve(pngUrl.slice(commaIdx + 1));
    };
    img.onerror = () => reject(new Error("No se pudo decodificar la imagen"));
    img.src = dataUrl;
  });
}

async function saveDroppedImageToRecursos(file: File, editPath: string): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Formato de imagen inválido");
  }

  let base64Data = dataUrl.slice(commaIdx + 1);
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    base64Data = await rasterizeDataUrlToPngBase64(dataUrl);
  }

  let rutaRelativa: string;
  try {
    rutaRelativa = await invoke<string>("paste_imagen", {
      rutaApunte: editPath,
      imagen: base64Data,
    });
  } catch {
    // Fallback a PNG vía canvas si el crate `image` no soporta el formato nativo
    const pngBase64 = await rasterizeDataUrlToPngBase64(dataUrl);
    rutaRelativa = await invoke<string>("paste_imagen", {
      rutaApunte: editPath,
      imagen: pngBase64,
    });
  }

  const parentDir = getParentDir(editPath);
  const absolutePath = parentDir ? `${parentDir}/${rutaRelativa}` : rutaRelativa;
  return convertFileSrc(absolutePath);
}

/**
 * Procesa archivos soltados en el editor: imágenes se copian a `.recursos/`
 * y archivos `.md` / `.txt` se insertan en la posición del cursor de drop.
 */
export async function handleDroppedFiles(
  editor: Editor,
  files: File[],
  pos: number,
  ctx: Pick<EditorToolsContext, "getCurrentEditPath" | "showToast">,
): Promise<void> {
  document.getElementById("tiptap-editor")?.classList.remove("is-file-drag-over");
  const editPath = ctx.getCurrentEditPath();
  if (!editPath) {
    ctx.showToast("Abre un apunte antes de soltar archivos", "error");
    return;
  }

  let insertedImages = 0;
  let insertedDocs = 0;
  let currentPos = Math.max(0, Math.min(pos, editor.state.doc.content.size));

  for (const file of files) {
    const isImage = file.type.startsWith("image/") || IMAGE_EXT_RE.test(file.name);
    const isMarkdown = file.type === "text/markdown" || MARKDOWN_EXT_RE.test(file.name);
    const isPlainText = file.type === "text/plain" || TEXT_EXT_RE.test(file.name);

    try {
      if (isImage) {
        const assetUrl = await saveDroppedImageToRecursos(file, editPath);
        const safePos = Math.min(currentPos, editor.state.doc.content.size);
        editor
          .chain()
          .focus()
          .insertContentAt(safePos, {
            type: "image",
            attrs: { src: assetUrl },
          })
          .run();
        currentPos = editor.state.selection.to;
        insertedImages += 1;
      } else if (isMarkdown) {
        const raw = await file.text();
        if (!raw.trim()) {
          ctx.showToast(`El archivo "${file.name}" está vacío`, "error");
          continue;
        }
        const html = await marked.parse(raw);
        const safePos = Math.min(currentPos, editor.state.doc.content.size);
        editor.chain().focus().insertContentAt(safePos, html).run();
        currentPos = editor.state.selection.to;
        insertedDocs += 1;
      } else if (isPlainText) {
        const raw = await file.text();
        if (!raw.trim()) {
          ctx.showToast(`El archivo "${file.name}" está vacío`, "error");
          continue;
        }
        const paragraphs = raw
          .split(/\r?\n/)
          .map((line) =>
            line.length > 0
              ? { type: "paragraph", content: [{ type: "text", text: line }] }
              : { type: "paragraph" },
          );
        const safePos = Math.min(currentPos, editor.state.doc.content.size);
        editor.chain().focus().insertContentAt(safePos, paragraphs).run();
        currentPos = editor.state.selection.to;
        insertedDocs += 1;
      } else {
        ctx.showToast(
          `Archivo no soportado: ${file.name} (solo imágenes, .md o .txt)`,
          "error",
        );
      }
    } catch (error: any) {
      console.error("Error al procesar archivo soltado:", file.name, error);
      ctx.showToast(`No se pudo insertar "${file.name}": ${error?.message ?? error}`, "error");
    }
  }

  if (insertedImages > 0 && insertedDocs === 0) {
    ctx.showToast(
      insertedImages === 1
        ? "Imagen insertada en el apunte"
        : `${insertedImages} imágenes insertadas en el apunte`,
      "success",
    );
  } else if (insertedDocs > 0) {
    ctx.showToast("Contenido de archivo insertado en el apunte", "success");
  }
}

/**
 * Configura la prevención global de navegación al soltar archivos fuera del editor
 * (necesario con `dragDropEnabled: false` en Tauri) y el feedback visual de dropzone.
 */
export function setupDropZoneFeedback(): void {
  window.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  window.addEventListener("drop", (e) => {
    if (!e.defaultPrevented) {
      e.preventDefault();
    }
  });

  const editorContainer = document.getElementById("tiptap-editor");
  if (!editorContainer) return;

  let dragDepth = 0;
  const resetDropHighlight = () => {
    dragDepth = 0;
    editorContainer.classList.remove("is-file-drag-over");
  };
  const hasFiles = (e: DragEvent) => {
    const types = Array.from(e.dataTransfer?.types ?? []);
    return types.includes("Files") && !types.includes("application/x-prosemirror-slice");
  };

  window.addEventListener("drop", resetDropHighlight);
  window.addEventListener("dragend", resetDropHighlight);
  window.addEventListener("blur", resetDropHighlight);

  editorContainer.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    dragDepth += 1;
    editorContainer.classList.add("is-file-drag-over");
  });

  editorContainer.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
  });

  editorContainer.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      editorContainer.classList.remove("is-file-drag-over");
    }
  });

  editorContainer.addEventListener("drop", resetDropHighlight, true);
}

/** Actualiza el ícono y el estado activo del selector de alineación en la barra. */
export function updateAlignToolbarState(editor: Editor, toolbar: HTMLElement): void {
  const alignBtn = document.getElementById("btn-align-menu");
  const alignIcon = document.getElementById("icon-align-current");
  const alignments: Array<{ cmd: string; value: "left" | "center" | "right" | "justify" }> = [
    { cmd: "alignLeft", value: "left" },
    { cmd: "alignCenter", value: "center" },
    { cmd: "alignRight", value: "right" },
    { cmd: "alignJustify", value: "justify" },
  ];

  let activeValue: "left" | "center" | "right" | "justify" = "left";
  let hasExplicitNonLeft = false;

  for (const item of alignments) {
    const active = editor.isActive({ textAlign: item.value });
    if (active) {
      activeValue = item.value;
      if (item.value !== "left") {
        hasExplicitNonLeft = true;
      }
    }
    const itemBtn = toolbar.querySelector<HTMLElement>(`[data-command="${item.cmd}"]`);
    if (itemBtn) {
      itemBtn.classList.toggle("is-active", active || (item.value === "left" && !hasExplicitNonLeft && !editor.isActive({ textAlign: "center" }) && !editor.isActive({ textAlign: "right" }) && !editor.isActive({ textAlign: "justify" })));
    }
  }

  if (alignIcon) {
    alignIcon.innerHTML = ALIGN_ICONS[activeValue];
  }
  if (alignBtn) {
    alignBtn.classList.toggle("is-active", hasExplicitNonLeft);
  }
}

/** Actualiza el contador sutil de palabras y caracteres en la barra inferior. */
export function updateEditorWordCount(editor: Editor): void {
  const el = document.getElementById("editor-word-count");
  if (!el) return;
  const words = editor.storage.characterCount?.words() ?? 0;
  const chars = editor.storage.characterCount?.characters() ?? 0;
  const wordLabel = words === 1 ? "palabra" : "palabras";
  const charLabel = chars === 1 ? "carácter" : "caracteres";
  el.textContent = `${words} ${wordLabel} · ${chars} ${charLabel}`;
}

export interface FindAndReplaceController {
  open: (withReplace?: boolean) => void;
  close: (restoreFocus?: boolean) => void;
  toggle: () => void;
  syncState: (editor: Editor) => void;
}

/**
 * Controla la barra flotante de Buscar y Reemplazar conectada a `@tiptap/extension-find-and-replace`.
 */
export function createFindAndReplaceController(
  ctx: EditorToolsContext,
): FindAndReplaceController {
  const bar = document.getElementById("editor-find-bar");
  const toggleBtn = document.getElementById("btn-toggle-find");
  const replaceToggleBtn = document.getElementById("btn-find-toggle-replace");
  const replaceRow = document.getElementById("find-replace-row");
  const findInput = document.getElementById("find-input") as HTMLInputElement | null;
  const replaceInput = document.getElementById("replace-input") as HTMLInputElement | null;
  const counterEl = document.getElementById("find-counter");
  const caseBtn = document.getElementById("btn-find-case");
  const wordBtn = document.getElementById("btn-find-word") as HTMLButtonElement | null;
  const regexBtn = document.getElementById("btn-find-regex");
  const prevBtn = document.getElementById("btn-find-prev") as HTMLButtonElement | null;
  const nextBtn = document.getElementById("btn-find-next") as HTMLButtonElement | null;
  const closeBtn = document.getElementById("btn-find-close");
  const replaceOneBtn = document.getElementById("btn-replace-one") as HTMLButtonElement | null;
  const replaceAllBtn = document.getElementById("btn-replace-all") as HTMLButtonElement | null;

  const setReplaceVisible = (visible: boolean) => {
    if (!replaceRow || !replaceToggleBtn) return;
    replaceRow.hidden = !visible;
    replaceToggleBtn.setAttribute("aria-expanded", String(visible));
  };

  const syncState = (editor: Editor) => {
    const storage = editor.storage.findAndReplace;
    if (!storage) return;

    const term = findInput ? findInput.value : storage.searchTerm;
    const resultsCount = storage.results.length;
    const currentIndex = storage.currentIndex;

    if (counterEl) {
      if (!term) {
        counterEl.textContent = "";
        counterEl.classList.remove("is-empty");
      } else if (resultsCount === 0) {
        counterEl.textContent = "0/0";
        counterEl.classList.add("is-empty");
      } else {
        const displayIdx = currentIndex === null ? 1 : currentIndex + 1;
        counterEl.textContent = `${displayIdx}/${resultsCount}`;
        counterEl.classList.remove("is-empty");
      }
    }

    if (findInput) {
      const invalidRegex =
        storage.useRegex &&
        term.length > 0 &&
        createSearchRegex(term, {
          caseSensitive: storage.caseSensitive,
          useRegex: true,
          wholeWord: false,
        }) === null;
      findInput.classList.toggle("is-invalid", invalidRegex);
    }

    caseBtn?.classList.toggle("is-active", storage.caseSensitive);
    caseBtn?.setAttribute("aria-pressed", String(storage.caseSensitive));

    if (wordBtn) {
      wordBtn.classList.toggle("is-active", storage.wholeWord && !storage.useRegex);
      wordBtn.setAttribute("aria-pressed", String(storage.wholeWord && !storage.useRegex));
      wordBtn.disabled = storage.useRegex;
      wordBtn.title = storage.useRegex
        ? "Palabra completa (desactivado en modo regex)"
        : "Palabra completa";
    }

    regexBtn?.classList.toggle("is-active", storage.useRegex);
    regexBtn?.setAttribute("aria-pressed", String(storage.useRegex));

    const hasMatches = resultsCount > 0;
    if (prevBtn) prevBtn.disabled = !hasMatches;
    if (nextBtn) nextBtn.disabled = !hasMatches;
    if (replaceOneBtn) replaceOneBtn.disabled = !hasMatches;
    if (replaceAllBtn) replaceAllBtn.disabled = !hasMatches;
  };

  const open = (withReplace?: boolean) => {
    const editor = ctx.getEditor();
    if (!bar || !editor) return;

    bar.hidden = false;
    toggleBtn?.classList.add("is-active");
    if (withReplace !== undefined) {
      setReplaceVisible(withReplace);
    }

    // Pre-cargar la selección actual del editor si es breve y de una sola línea
    const { from, to, empty } = editor.state.selection;
    if (!empty && findInput) {
      const selected = editor.state.doc.textBetween(from, to, " ");
      if (selected.length > 0 && selected.length <= 120 && !selected.includes("\n")) {
        findInput.value = selected;
        editor.commands.setSearchTerm(selected);
      }
    } else if (findInput && findInput.value) {
      editor.commands.setSearchTerm(findInput.value);
    }

    syncState(editor);
    const focusTarget = withReplace && findInput?.value ? replaceInput : findInput;
    requestAnimationFrame(() => {
      focusTarget?.focus();
      focusTarget?.select();
    });
  };

  const close = (restoreFocus = true) => {
    if (!bar) return;
    bar.hidden = true;
    setReplaceVisible(false);
    toggleBtn?.classList.remove("is-active");
    const editor = ctx.getEditor();
    if (editor) {
      editor.commands.clearSearch();
      syncState(editor);
      if (restoreFocus && ctx.isEditorViewActive()) {
        editor.commands.focus();
      }
    }
  };

  const toggle = () => {
    if (!bar) return;
    if (bar.hidden) {
      open(false);
    } else {
      close();
    }
  };

  toggleBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    toggle();
  });

  replaceToggleBtn?.addEventListener("click", () => {
    const isExpanded = replaceToggleBtn.getAttribute("aria-expanded") === "true";
    setReplaceVisible(!isExpanded);
    if (!isExpanded) {
      replaceInput?.focus();
    }
  });

  findInput?.addEventListener("input", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.setSearchTerm(findInput.value);
    syncState(editor);
  });

  findInput?.addEventListener("keydown", (e) => {
    const editor = ctx.getEditor();
    if (!editor) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) {
        editor.commands.goToPreviousResult();
      } else {
        editor.commands.goToNextResult();
      }
      syncState(editor);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });

  replaceInput?.addEventListener("input", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.setReplaceTerm(replaceInput.value);
  });

  replaceInput?.addEventListener("keydown", (e) => {
    const editor = ctx.getEditor();
    if (!editor) return;
    if (e.key === "Enter") {
      e.preventDefault();
      editor.commands.setReplaceTerm(replaceInput.value);
      editor.commands.replace();
      syncState(editor);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });

  caseBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.setCaseSensitive(!editor.storage.findAndReplace.caseSensitive);
    syncState(editor);
    findInput?.focus();
  });

  wordBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor || editor.storage.findAndReplace.useRegex) return;
    editor.commands.setWholeWord(!editor.storage.findAndReplace.wholeWord);
    syncState(editor);
    findInput?.focus();
  });

  regexBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.setUseRegex(!editor.storage.findAndReplace.useRegex);
    syncState(editor);
    findInput?.focus();
  });

  prevBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.goToPreviousResult();
    syncState(editor);
  });

  nextBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor) return;
    editor.commands.goToNextResult();
    syncState(editor);
  });

  replaceOneBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor || !replaceInput) return;
    editor.commands.setReplaceTerm(replaceInput.value);
    editor.commands.replace();
    syncState(editor);
  });

  replaceAllBtn?.addEventListener("click", () => {
    const editor = ctx.getEditor();
    if (!editor || !replaceInput) return;
    editor.commands.setReplaceTerm(replaceInput.value);
    const total = editor.storage.findAndReplace.results.length;
    editor.commands.replaceAll();
    syncState(editor);
    if (total > 0) {
      ctx.showToast(
        total === 1 ? "Se reemplazó 1 coincidencia" : `Se reemplazaron ${total} coincidencias`,
        "success",
      );
    }
  });

  closeBtn?.addEventListener("click", () => {
    close();
  });

  window.addEventListener("keydown", (e) => {
    if (!ctx.isEditorViewActive()) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === "f") {
      e.preventDefault();
      open(false);
    } else if ((e.ctrlKey || e.metaKey) && key === "h") {
      e.preventDefault();
      open(true);
    } else if (e.key === "Escape" && bar && !bar.hidden) {
      e.preventDefault();
      close();
    }
  });

  return { open, close, toggle, syncState };
}

export interface TocController {
  render: (anchors: TableOfContentDataItem[]) => void;
  setOpen: (open: boolean, persist?: boolean) => void;
  syncResponsiveDefault: () => void;
}

/**
 * Barra lateral de Tabla de Contenidos (TOC) nativa conectada a `@tiptap/extension-table-of-contents`.
 * Respeta automáticamente los colores de tema claro y oscuro mediante CSS variables.
 */
export function createTocController(ctx: EditorToolsContext): TocController {
  const workspace = document.getElementById("editor-workspace");
  const toggleBtn = document.getElementById("btn-toggle-toc");
  const listEl = document.getElementById("editor-toc-list");
  const countEl = document.getElementById("editor-toc-count");

  let latestAnchors: TableOfContentDataItem[] = [];
  let lastStructureSignature = "";
  let lastActiveIndex = -1;

  const getStoredPreference = (): boolean | null => {
    try {
      const saved = localStorage.getItem(TOC_STORAGE_KEY);
      if (saved === "true") return true;
      if (saved === "false") return false;
    } catch {
      /* storage bloqueado */
    }
    return null;
  };

  const setOpen = (open: boolean, persist = true) => {
    if (!workspace) return;
    workspace.classList.toggle("toc-collapsed", !open);
    toggleBtn?.classList.toggle("is-active", open);
    toggleBtn?.setAttribute("aria-pressed", String(open));
    if (persist) {
      try {
        localStorage.setItem(TOC_STORAGE_KEY, String(open));
      } catch {
        /* sin persistencia */
      }
    }
  };

  const syncResponsiveDefault = () => {
    const saved = getStoredPreference();
    setOpen(saved !== null ? saved : window.innerWidth > 900, false);
  };

  const resolveHeadingElement = (
    editor: Editor,
    anchor: TableOfContentDataItem,
  ): HTMLElement | null => {
    const dom = editor.view.nodeDOM(anchor.pos);
    if (dom instanceof HTMLElement) return dom;
    if (anchor.id) {
      return editor.view.dom.querySelector<HTMLElement>(
        `[data-toc-id="${CSS.escape(anchor.id)}"]`,
      );
    }
    return null;
  };

  const computeActiveIndex = (
    editor: Editor,
    anchors: TableOfContentDataItem[],
  ): number => {
    if (anchors.length === 0) return -1;
    const scrollEl = document.querySelector<HTMLElement>("#tiptap-editor .ProseMirror");
    if (!scrollEl) {
      return anchors.findIndex((a) => a.isActive);
    }

    const scrollTop = scrollEl.scrollTop;
    const isScrollable = scrollEl.scrollHeight > scrollEl.clientHeight + 4;
    if (isScrollable && scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 8) {
      return anchors.length - 1;
    }

    let activeIdx = -1;
    const threshold = scrollTop + 56;
    anchors.forEach((anchor, idx) => {
      const el = resolveHeadingElement(editor, anchor);
      if (el && el.offsetTop <= threshold) {
        activeIdx = idx;
      }
    });

    if (activeIdx === -1) {
      const tocActiveIdx = anchors.findIndex((a) => a.isActive);
      return tocActiveIdx !== -1 ? tocActiveIdx : 0;
    }
    return activeIdx;
  };

  const applyActiveStates = (activeIdx: number) => {
    if (!listEl) return;
    const items = listEl.querySelectorAll<HTMLButtonElement>(".editor-toc-item");
    items.forEach((item, idx) => {
      item.classList.toggle("is-active", idx === activeIdx);
      item.classList.toggle("is-scrolled-over", activeIdx !== -1 && idx < activeIdx);
    });
    if (
      activeIdx !== lastActiveIndex &&
      activeIdx >= 0 &&
      items[activeIdx] &&
      !workspace?.classList.contains("toc-collapsed")
    ) {
      items[activeIdx].scrollIntoView({ block: "nearest" });
    }
    lastActiveIndex = activeIdx;
  };

  const render = (anchors: TableOfContentDataItem[]) => {
    latestAnchors = anchors;
    if (!listEl) return;

    const editor = ctx.getEditor();
    const activeIdx = editor ? computeActiveIndex(editor, anchors) : -1;
    const signature = anchors
      .map((a) => `${a.id}:${a.level}:${a.textContent}`)
      .join("|");

    // Evita reconstruir nodos DOM en cada pixel de scroll cuando la estructura no cambió
    if (signature === lastStructureSignature && listEl.children.length > 0) {
      applyActiveStates(activeIdx);
      return;
    }

    lastStructureSignature = signature;
    lastActiveIndex = -1;

    if (countEl) {
      countEl.textContent = String(anchors.length);
    }

    listEl.innerHTML = "";
    if (anchors.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "editor-toc-empty";
      emptyMsg.textContent = "Agrega títulos (H1–H3) para ver el esquema del apunte.";
      listEl.appendChild(emptyMsg);
      return;
    }

    anchors.forEach((anchor, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "editor-toc-item";
      const level = Math.max(1, Math.min(6, anchor.level || anchor.originalLevel || 1));
      btn.dataset.level = String(level);
      btn.title = anchor.textContent;

      const label = document.createElement("span");
      label.className = "editor-toc-item-label";
      label.textContent = anchor.textContent;
      btn.appendChild(label);

      btn.addEventListener("click", () => {
        const currentEditor = ctx.getEditor();
        if (!currentEditor) return;
        const targetEl = resolveHeadingElement(currentEditor, anchor);
        const scrollEl = document.querySelector<HTMLElement>("#tiptap-editor .ProseMirror");
        if (targetEl && scrollEl) {
          scrollEl.scrollTo({
            top: Math.max(0, targetEl.offsetTop - 16),
            behavior: "smooth",
          });
          targetEl.classList.remove("toc-target-flash");
          void targetEl.offsetWidth;
          targetEl.classList.add("toc-target-flash");
        }
        applyActiveStates(idx);
      });

      listEl.appendChild(btn);
    });

    applyActiveStates(activeIdx);
  };

  toggleBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    if (!workspace) return;
    const isCurrentlyCollapsed = workspace.classList.contains("toc-collapsed");
    setOpen(isCurrentlyCollapsed, true);
    if (isCurrentlyCollapsed) {
      render(latestAnchors);
    }
  });

  syncResponsiveDefault();

  return { render, setOpen, syncResponsiveDefault };
}
