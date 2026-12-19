// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useId, useMemo, useRef } from 'react';

export default function SmartAutocompleteInput({
  value,
  onChange,
  isOpen,
  onOpenChange,
  sections = [],
  renderItem,
  onSelectOption,
  showClear = false,
  onClear,
  clearLabel = 'Clear',
  dropdownStyle,
  containerRef,
  type = 'text',
  required = false,
  placeholder = '',
  autoComplete = 'off',
  onFocus,
  onKeyDown,
  ...inputProps
}) {
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const itemRefs = useRef(new Map());

  // Flatten sections into an indexed list while preserving section boundaries for rendering
  const { flatItems, indexedSections } = useMemo(() => {
    const flat = [];
    const mappedSections = [];
    for (const sec of sections) {
      const items = sec.items || [];
      if (items.length === 0) continue;
      const startIndex = flat.length;
      const indexedItems = items.map((item, offset) => {
        const flatIndex = startIndex + offset;
        const entry = { ...item, _flatIndex: flatIndex };
        flat.push(entry);
        return entry;
      });
      mappedSections.push({
        id: sec.id || sec.header || `sec-${startIndex}`,
        header: sec.header || null,
        items: indexedItems,
      });
    }
    return { flatItems: flat, indexedSections: mappedSections };
  }, [sections]);

  const itemKeysSignature = useMemo(
    () => flatItems.map((it) => String(it.key)).join('\u0001'),
    [flatItems]
  );

  const buildResetKey = (openState) => `${openState ? '1' : '0'}|${value ?? ''}|${itemKeysSignature}`;
  const resetKey = buildResetKey(isOpen);

  const [activeState, setActiveState] = useState({ key: '', index: -1 });
  const activeIndex = activeState.key === resetKey ? activeState.index : -1;

  const hasVisibleDropdown = Boolean(isOpen && flatItems.length > 0);
  const activeOptionId =
    hasVisibleDropdown && activeIndex >= 0 && flatItems[activeIndex]
      ? `${baseId}-opt-${activeIndex}`
      : undefined;

  // Scroll highlighted option into view during keyboard navigation
  useEffect(() => {
    if (!hasVisibleDropdown || activeIndex < 0) return;
    const node = itemRefs.current.get(activeIndex);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, hasVisibleDropdown]);

  const selectItem = (item) => {
    if (!item) return;
    if (item.onSelect) {
      item.onSelect(item);
    } else if (onSelectOption) {
      onSelectOption(item);
    }
    if (!item.keepOpen) {
      onOpenChange?.(false);
    }
    setActiveState({ key: '', index: -1 });
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (flatItems.length > 0) {
        e.preventDefault();
        if (!isOpen) {
          onOpenChange?.(true);
          setActiveState({ key: buildResetKey(true), index: 0 });
        } else {
          const next = activeIndex < flatItems.length - 1 ? activeIndex + 1 : 0;
          setActiveState({ key: resetKey, index: next });
        }
      }
    } else if (e.key === 'ArrowUp') {
      if (flatItems.length > 0) {
        e.preventDefault();
        if (!isOpen) {
          onOpenChange?.(true);
          setActiveState({ key: buildResetKey(true), index: flatItems.length - 1 });
        } else {
          const next = activeIndex > 0 ? activeIndex - 1 : flatItems.length - 1;
          setActiveState({ key: resetKey, index: next });
        }
      }
    } else if (e.key === 'Enter') {
      if (hasVisibleDropdown && activeIndex >= 0 && flatItems[activeIndex]) {
        e.preventDefault();
        selectItem(flatItems[activeIndex]);
        return;
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        onOpenChange?.(false);
        setActiveState({ key: '', index: -1 });
      }
    }

    onKeyDown?.(e);
  };

  return (
    <div className="autocomplete-wrapper" ref={containerRef}>
      <input
        {...inputProps}
        type={type}
        value={value}
        onChange={(e) => onChange?.(e.target.value, e)}
        onFocus={(e) => onFocus?.(e)}
        onKeyDown={handleInputKeyDown}
        required={required}
        placeholder={placeholder}
        autoComplete={autoComplete}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={hasVisibleDropdown}
        aria-controls={hasVisibleDropdown ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
      />
      {showClear && Boolean(value) && (
        <button
          type="button"
          className="search-clear"
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => {
            onClear?.();
            onOpenChange?.(false);
            setActiveState({ key: '', index: -1 });
          }}
        >
          ✕
        </button>
      )}
      {hasVisibleDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className="autocomplete-dropdown"
          style={dropdownStyle}
        >
          {indexedSections.map((sec) => (
            <div key={sec.id} role="presentation">
              {sec.header && (
                <div className="ac-section-header" role="presentation">
                  {sec.header}
                </div>
              )}
              {sec.items.map((item) => {
                const isItemActive = item._flatIndex === activeIndex;
                return (
                  <div
                    key={item.key}
                    id={`${baseId}-opt-${item._flatIndex}`}
                    ref={(el) => {
                      if (el) {
                        itemRefs.current.set(item._flatIndex, el);
                      } else {
                        itemRefs.current.delete(item._flatIndex);
                      }
                    }}
                    role="option"
                    aria-selected={isItemActive}
                    className={`autocomplete-item ${isItemActive ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveState({ key: resetKey, index: item._flatIndex })}
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                    onClick={() => selectItem(item)}
                  >
                    {renderItem(item, isItemActive)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
