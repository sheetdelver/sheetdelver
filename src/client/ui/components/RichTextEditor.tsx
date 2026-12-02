'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
// import Underline from '@tiptap/extension-underline';
// import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { useEffect, useState, useMemo, useRef, type ReactNode } from 'react';
import { JournalSecret } from './journalSecretNode';

import type { RichTextEditorProps, RichTextTheme } from '@shared/sdk/ui';
export type { RichTextTheme } from '@shared/sdk/ui';

export const DASHBOARD_THEME: RichTextTheme = {
    container: 'sd-ui-panel relative group h-full flex flex-col rounded-lg overflow-hidden',
    toolbar: {
        container: 'sd-ui-inset border-b sd-ui-divider p-2 flex flex-wrap gap-1 items-center sticky top-0 z-10',
        button: 'sd-ui-button p-2 rounded-md transition-colors',
        buttonActive: 'sd-ui-button sd-ui-button-primary p-2 rounded-md',
        separator: 'h-6 border-l sd-ui-divider mx-1',
        actionButton: 'sd-ui-button px-3 py-1 text-xs font-medium rounded-md mr-2',
        saveButton: 'sd-ui-button sd-ui-button-primary px-3 py-1 text-xs font-medium rounded-md flex items-center gap-1 shadow-sm'
    },
    editor: 'max-w-none focus:outline-none min-h-[300px] p-4 font-sans',
    editButton: 'sd-ui-button px-4 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2 shadow-sm backdrop-blur-sm'
};

const ToolbarButton = ({ onClick, isActive, children, title, theme }: { onClick: () => void; isActive?: boolean; children: ReactNode; title: string; theme: RichTextTheme }) => (
    <button
        type="button"
        onClick={onClick}
        title={title}
        className={isActive ? theme.toolbar.buttonActive : theme.toolbar.button}
    >
        {children}
    </button>
);

export default function RichTextEditor({
    content,
    onSave, onChange, onCancel, initialEditing = false, className, minHeight, placeholder,
    editButtonText = 'Edit Note',
    theme = DASHBOARD_THEME
}: RichTextEditorProps) {
    const [isEditing, setIsEditing] = useState(initialEditing);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isEmpty, setIsEmpty] = useState(false);
    const saving = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const sourceBaseline = useRef<{ source: string; observed: string; parsed: string; editor: unknown } | null>(null);

    const extensions = useMemo(() => [
        StarterKit,
        JournalSecret,
        // Underline, // Causing duplicate warning
        // Link.configure({ // Causing duplicate warning
        //     openOnClick: false,
        // }),
        Image,
        TextAlign.configure({
            types: ['heading', 'paragraph'],
        }),
    ], []);

    const editor = useEditor({
        extensions,
        content: content,
        editable: isEditing && !isSaving,
        onUpdate: ({ editor }) => setIsEmpty(editor.isEmpty),
        onCreate: ({ editor }) => setIsEmpty(editor.isEmpty),
        editorProps: {
            attributes: {
                // Tailwind preflight flattens semantic headings and list markers;
                // this stable class restores them without coupling module themes to Core CSS.
                class: `${theme.editor} rich-text-content`,
                ...(typeof minHeight === 'number' && Number.isFinite(minHeight) && minHeight >= 0 ? { style: `min-height: ${minHeight}px` } : {}),
            },
        },
        immediatelyRender: false,
    }, [extensions]); // Theme changes must not discard an unsaved draft.

    // Update content if prop changes externally
    useEffect(() => {
        if (editor && (sourceBaseline.current?.observed !== content || sourceBaseline.current.editor !== editor)) {
            if (saving.current || (isEditing && sourceBaseline.current?.editor === editor && editor.getHTML() !== sourceBaseline.current.parsed)) return;
            if (content !== editor.getHTML()) editor.commands.setContent(content);
            sourceBaseline.current = { source: content, observed: content, parsed: editor.getHTML(), editor };
        }
    }, [content, editor, isEditing, isSaving]);

    // Update editable state
    useEffect(() => {
        if (editor) {
            editor.setEditable(isEditing && !isSaving);
        }
    }, [isEditing, isSaving, editor]);

    if (!editor) {
        return null;
    }

    const handleSave = async () => {
        if (saving.current) return;
        const save = onSave ?? onChange;
        if (!save) { setSaveError('No save action is available.'); return; }
        if (sourceBaseline.current?.observed !== content) {
            setSaveError('This content changed elsewhere. Copy your draft if needed, then cancel to load the latest version.');
            return;
        }
        const html = editor.getHTML();
        const source = html === sourceBaseline.current?.parsed ? sourceBaseline.current.source : html;
        saving.current = true;
        setIsSaving(true);
        setSaveError(null);
        try {
            await save(source);
            if (mounted.current) {
                sourceBaseline.current = { source, observed: sourceBaseline.current?.observed ?? content, parsed: html, editor };
                setIsEditing(false);
            }
        } catch {
            if (mounted.current) setSaveError('Could not save your changes. Your draft is still here; try again.');
        } finally {
            saving.current = false;
            if (mounted.current) setIsSaving(false);
        }
    };

    const handleCancel = () => {
        if (saving.current) return;
        editor.commands.setContent(content);
        sourceBaseline.current = { source: content, observed: content, parsed: editor.getHTML(), editor };
        setSaveError(null);
        setIsEditing(false);
        onCancel?.();
    };

    return (
        <div className={`${theme.container} ${className ?? ''}`} aria-busy={isSaving}>
            {/* Toolbar - Only visible when editing */}
            {isEditing && (
                <fieldset disabled={isSaving} className={`${theme.toolbar.container} min-w-0`}>
                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleBold().run()}
                        isActive={editor.isActive('bold')}
                        title="Bold"
                        theme={theme}
                    >
                        <strong className="font-serif">B</strong>
                    </ToolbarButton>
                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleItalic().run()}
                        isActive={editor.isActive('italic')}
                        title="Italic"
                        theme={theme}
                    >
                        <em className="font-serif">I</em>
                    </ToolbarButton>
                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleUnderline().run()}
                        isActive={editor.isActive('underline')}
                        title="Underline"
                        theme={theme}
                    >
                        <span className="underline font-serif">U</span>
                    </ToolbarButton>

                    <div className={theme.toolbar.separator}></div>

                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                        isActive={editor.isActive('heading', { level: 1 })}
                        title="H1"
                        theme={theme}
                    >
                        H1
                    </ToolbarButton>
                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                        isActive={editor.isActive('heading', { level: 2 })}
                        title="H2"
                        theme={theme}
                    >
                        H2
                    </ToolbarButton>

                    <div className={theme.toolbar.separator}></div>

                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleBulletList().run()}
                        isActive={editor.isActive('bulletList')}
                        title="Bullet List"
                        theme={theme}
                    >
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8 6h13v2H8V6zm0 5h13v2H8v-2zm0 5h13v2H8v-2zM4 6h2v2H4V6zm0 5h2v2H4v-2zm0 5h2v2H4v-2z" /></svg>
                    </ToolbarButton>
                    <ToolbarButton
                        onClick={() => editor.chain().focus().toggleOrderedList().run()}
                        isActive={editor.isActive('orderedList')}
                        title="Ordered List"
                        theme={theme}
                    >
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M7 6h14v2H7V6zm0 5h14v2H7v-2zm0 5h14v2H7v-2zM3 6h2v2H3V6zm0 5h2v2H3v-2zm0 5h2v2H3v-2z" /></svg>
                    </ToolbarButton>

                    <div className={theme.toolbar.separator}></div>

                    <ToolbarButton
                        onClick={() => editor.chain().focus().setHorizontalRule().run()}
                        title="Horizontal Rule"
                        theme={theme}
                    >
                        —
                    </ToolbarButton>

                    <div className="flex-1"></div>

                    {/* Action Buttons */}
                    <button
                        type="button"
                        onClick={handleCancel}
                        className={theme.toolbar.actionButton}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleSave()}
                        className={theme.toolbar.saveButton}
                    >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                        {isSaving ? 'Saving…' : 'Save'}
                    </button>
                </fieldset>
            )}
            {saveError && <p role="alert" className="p-3 text-sm">{saveError}</p>}

            {/* Editor Content */}
            <div className={`flex-1 overflow-y-auto scrollbar-hide ${!isEditing ? 'cursor-default' : 'bg-white/5'}`}>
                {isEditing && isEmpty && placeholder && <p className="px-4 pt-2 text-sm opacity-60">{placeholder}</p>}
                <EditorContent editor={editor} className="h-full" style={minHeight !== undefined ? { minHeight } : undefined} />
            </div>

            {/* Edit Button - Visible when not editing */}
            {!isEditing && (
                <div className="p-4 z-10 w-full flex justify-center lg:justify-end">
                    <button
                        type="button"
                        onClick={() => { setSaveError(null); setIsEditing(true); }}
                        className={`w-full lg:w-auto justify-center ${theme.editButton}`}
                    >
                        {editButtonText}
                    </button>
                </div>
            )}
        </div>
    );
}
