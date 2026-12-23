import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { getWidget, type WidgetConfig } from '@firstform/campus-hub-engine';
import { AppIcon } from '@firstform/campus-hub-engine';
import { widgetSurfaceStyle, widgetTheme } from '@firstform/campus-hub-widget-sdk';
import {
  detectWidgetLayoutDiagnostics,
  EMPTY_WIDGET_LAYOUT_DIAGNOSTICS,
  equalWidgetLayoutDiagnostics,
  getWidgetLayoutIssueMessage,
  hasWidgetLayoutIssue,
} from '../lib/widget-layout-diagnostics';

interface EditableWidgetProps {
  widget: WidgetConfig;
  theme: {
    primary: string;
    accent: string;
    background: string;
  };
  /** Colours of the display's other tone, for a widget held in it. */
  counterTheme?: EditableWidgetProps['theme'];
  onEdit: (widgetId: string) => void;
  onDelete: (widgetId: string) => void;
  onLayoutIssueChange?: (widgetId: string, hasLayoutIssue: boolean) => void;
}

export default function EditableWidget({
  widget,
  theme,
  counterTheme,
  onEdit,
  onDelete,
  onLayoutIssueChange,
}: EditableWidgetProps) {
  const [showMenu, setShowMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [layoutDiagnostics, setLayoutDiagnostics] = useState(
    EMPTY_WIDGET_LAYOUT_DIAGNOSTICS,
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anchorRectRef = useRef<DOMRect | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const widgetDef = getWidget(widget.type);
  const ownTheme = widgetTheme(theme, widget.appearance, counterTheme);
  const WidgetComponent = widgetDef?.component;
  const hasLayoutIssue = hasWidgetLayoutIssue(layoutDiagnostics);
  const layoutIssueMessage = getWidgetLayoutIssueMessage(layoutDiagnostics);

  // Close menu when clicking outside
  useEffect(() => {
    if (!showMenu) return;

    const handleClickOutside = (e: Event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setShowMenu(false);
        setShowDeleteConfirm(false);
      }
    };

    // pointerdown (not mousedown) so taps dismiss the menu on touch too.
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [showMenu]);

  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (buttonRef.current) {
      anchorRectRef.current = buttonRef.current.getBoundingClientRect();
    }
    setShowMenu((prev) => !prev);
    setShowDeleteConfirm(false);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // On touch, contextmenu comes from a long press (Android). The desktop
    // menu doesn't belong there — the mobile shell has its own selection
    // actions — so only suppress the native callout.
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return;
    }
    // Create a zero-size rect at cursor position so the menu appears there
    anchorRectRef.current = new DOMRect(e.clientX, e.clientY, 0, 0);
    setShowMenu(true);
    setShowDeleteConfirm(false);
  };

  useEffect(() => {
    if (!showMenu) return;

    const positionMenu = () => {
      const anchorRect = anchorRectRef.current;
      const menuEl = menuRef.current;
      if (!anchorRect || !menuEl) return;

      const menuRect = menuEl.getBoundingClientRect();
      const padding = 8;

      // If anchor has zero size (right-click), position at cursor; otherwise below the button
      let top = anchorRect.height === 0 ? anchorRect.top : anchorRect.bottom + 8;
      let left = anchorRect.left;

      if (left + menuRect.width + padding > window.innerWidth) {
        left = window.innerWidth - menuRect.width - padding;
      }
      if (left < padding) left = padding;

      if (top + menuRect.height + padding > window.innerHeight) {
        const above = anchorRect.top - 8 - menuRect.height;
        if (above >= padding) {
          top = above;
        } else {
          top = Math.max(padding, window.innerHeight - menuRect.height - padding);
        }
      }

      setMenuPosition({ top, left });
    };

    positionMenu();
    window.addEventListener('resize', positionMenu);
    return () => window.removeEventListener('resize', positionMenu);
  }, [showMenu]);

  useEffect(() => {
    const container = contentRef.current;
    if (!container || typeof window === 'undefined') return;

    let frameId = 0;

    const measure = () => {
      frameId = 0;
      const nextDiagnostics = detectWidgetLayoutDiagnostics(container, {
        includeScrollMetrics: false,
        tolerance: 2,
      });
      setLayoutDiagnostics((previous) =>
        equalWidgetLayoutDiagnostics(previous, nextDiagnostics)
          ? previous
          : nextDiagnostics,
      );
    };

    const queueMeasure = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(measure);
    };

    queueMeasure();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => queueMeasure())
        : null;
    resizeObserver?.observe(container);

    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => queueMeasure())
        : null;
    mutationObserver?.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });

    container.addEventListener('load', queueMeasure, true);
    window.addEventListener('resize', queueMeasure);

    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      container.removeEventListener('load', queueMeasure, true);
      window.removeEventListener('resize', queueMeasure);
    };
  }, [widget.id, widget.type, widget.w, widget.h, widget.props]);

  useEffect(() => {
    onLayoutIssueChange?.(widget.id, hasLayoutIssue);
  }, [hasLayoutIssue, onLayoutIssueChange, widget.id]);

  useEffect(() => {
    return () => {
      onLayoutIssueChange?.(widget.id, false);
    };
  }, [onLayoutIssueChange, widget.id]);

  if (!WidgetComponent) {
    return (
      <div className="h-full flex items-center justify-center bg-red-50 text-red-600 rounded-lg">
        <span>Unknown widget type: {widget.type}</span>
      </div>
    );
  }

  const menu = showMenu && typeof document !== 'undefined' && createPortal(
    <div
      ref={menuRef}
      className="widget-edit-dialog fixed z-[9999] rounded-xl shadow-2xl p-2 min-w-[180px] border backdrop-blur-xl"
      style={{
        top: menuPosition.top,
        left: menuPosition.left,
        backgroundColor: `${theme.primary}e6`,
        borderColor: `${theme.accent}55`,
        color: '#ffffff',
        '--ui-item-hover': `${theme.primary}26`,
        '--ui-item-border': 'rgba(255, 255, 255, 0.15)',
      } as React.CSSProperties}
    >
      {/* Widget Name */}
      <div className="px-3 py-2 border-b mb-2" style={{ borderColor: 'var(--ui-item-border)' }}>
        <span className="text-sm font-medium flex items-center gap-2" style={{ color: theme.accent }}>
          {widgetDef && <AppIcon name={widgetDef.icon} className="w-4 h-4" />}
          {widgetDef?.name}
        </span>
      </div>

      {/* Settings */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onEdit(widget.id);
          setShowMenu(false);
        }}
        className="w-full flex items-center gap-3 px-3 py-2 text-sm hover:bg-[var(--ui-item-hover)] rounded-lg transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        Configure
      </button>

      {/* Delete */}
      {showDeleteConfirm ? (
        <div className="flex gap-2 px-3 py-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(widget.id);
              setShowMenu(false);
            }}
            className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Delete
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowDeleteConfirm(false);
            }}
            className="flex-1 py-2 hover:bg-[var(--ui-item-hover)] text-sm font-medium rounded-lg transition-colors"
            style={{ backgroundColor: `${theme.primary}1a` }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowDeleteConfirm(true);
          }}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          </svg>
          Delete Widget
        </button>
      )}
    </div>,
    document.body
  );

  return (
    <div className="h-full relative group" onContextMenu={handleContextMenu}>
      {/* Widget Content */}
      <div
        ref={contentRef}
        data-widget-frame=""
        className={`h-full rounded-xl overflow-hidden ${hasLayoutIssue ? 'ring-2 ring-inset ring-amber-400/80' : ''}`}
        style={{ backgroundColor: `${theme.primary}40`, ...widgetSurfaceStyle(theme, ownTheme, widget.appearance) }}
        title={hasLayoutIssue ? layoutIssueMessage : undefined}
      >
        <WidgetComponent config={widget.props} theme={ownTheme} />
      </div>

      {/* Status badges sit bottom-left: widget titles live at the top, and
          the content a "Clipped" widget loses is at the bottom anyway. */}
      {(hasLayoutIssue || widget.visibilityCondition) && (
        <div className="widget-preview-control pointer-events-none absolute bottom-2 left-2 z-20 flex gap-1">
          {hasLayoutIssue && (
            <div
              className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-950 shadow-sm"
              title={layoutIssueMessage}
            >
              Clipped
            </div>
          )}
          {widget.visibilityCondition && (
            <div
              className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-950 shadow-sm"
              title={`Visible when ${widget.visibilityCondition.source.key} ${widget.visibilityCondition.operator}`}
            >
              Conditional
            </div>
          )}
        </div>
      )}

      {/* Drag Handle - leaves edges free for resize handles */}
      <div className="gs-drag-handle absolute inset-4 cursor-move z-10" />

      {/* Single Menu Button - always visible on hover */}
      <button
        ref={buttonRef}
        onClick={handleMenuClick}
        className={`widget-preview-control absolute top-1.5 right-1.5 z-30 p-1 rounded-md shadow-sm backdrop-blur-sm transition-all ${
          showMenu
            ? 'bg-white text-gray-900'
            : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-black/85'
        }`}
        title="Widget options"
        aria-label="Widget options"
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" />
        </svg>
      </button>

      {/* Menu Portal */}
      {menu}
    </div>
  );
}
