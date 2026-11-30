import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

/**
 * UI/accessibility contract tests for the TermMoor webview shell.
 *
 * The webview entrypoint owns the DOM and cannot be imported in a Node test
 * (it calls `acquireVsCodeApi`, mounts xterm, and imports CSS), so these tests
 * pin the interaction structure directly against the source. Each assertion
 * maps to a user-visible acceptance check documented in the PR notes.
 */

// scripts/test.mjs recreates dist-test, but a worker may add another test
// bundle there. Resolve the repository from this test's source path.
const root = path.resolve(__dirname, '..');
const mainTs = fs.readFileSync(path.join(root, 'webview', 'main.ts'), 'utf8');
const styleCss = fs.readFileSync(path.join(root, 'webview', 'style.css'), 'utf8');
const terminalTs = fs.readFileSync(
  path.join(root, 'webview', 'terminal', 'TerminalView.ts'),
  'utf8'
);

/** Returns the source of `function name(...) { ... }` by brace matching. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} not found`);
  const open = source.indexOf('{', start);
  assert.ok(open >= 0, `function ${name} has no body`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(open, i + 1);
      }
    }
  }
  throw new Error(`unterminated function ${name}`);
}

function cssBlock(selector: string): string {
  const match = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(
    styleCss
  );
  assert.ok(match, `CSS block ${selector} not found`);
  return match[1];
}

test('tablist is named and owns the tab strip; add button is a sibling', () => {
  assert.match(mainTs, /role="tablist"/, 'tablist role is declared');
  assert.match(mainTs, /aria-orientation="horizontal"/, 'tablist orientation is declared');
  assert.match(
    mainTs,
    /tabListEl\.setAttribute\('aria-label', current\.strings\.appName\)/,
    'tablist receives an accessible name on every render'
  );
  // The add button must live outside the tablist but inside the strip.
  assert.match(mainTs, /<div class="tab-list" id="tab-list" role="tablist"/);
  assert.match(mainTs, /<button type="button" class="tab-add" id="tab-add"/);
  const tabBarBlock = mainTs.slice(
    mainTs.indexOf('<div class="tab-bar" id="tab-bar">'),
    mainTs.indexOf('<div class="search-row"')
  );
  assert.ok(
    tabBarBlock.indexOf('id="tab-list"') < tabBarBlock.indexOf('id="tab-add"'),
    'add button is a sibling after the tablist'
  );
  assert.match(
    mainTs,
    /tabAddEl\.setAttribute\('aria-label', current\.strings\.newTerminal\)/,
    'add button is labelled'
  );
});

test('primary tab is a focusable button with roving tabindex and a paired tabpanel', () => {
  assert.match(mainTs, /const tabBtn = document\.createElement\('button'\)/);
  assert.match(mainTs, /tabBtn\.setAttribute\('role', 'tab'\)/);
  assert.match(mainTs, /tabBtn\.setAttribute\('aria-selected', String\(isActive\)\)/);
  assert.match(mainTs, /tabBtn\.setAttribute\('aria-controls', tabPanelId\(tab\.id\)\)/);
  // Exactly one tab stop: only the current/roving tab is tabbable.
  assert.match(mainTs, /tabBtn\.tabIndex = tab\.id === rovingId \? 0 : -1/);

  // Every terminal pane is the labelled tabpanel for its tab button.
  assert.match(mainTs, /paneEl\.setAttribute\('role', 'tabpanel'\)/);
  assert.match(mainTs, /paneEl\.id = tabPanelId\(tabId\)/);
  assert.match(mainTs, /pane\.el\.setAttribute\('aria-labelledby', tabButtonId\(tab\.id\)\)/);
  assert.match(mainTs, /pane\.el\.setAttribute\('aria-label', tab\.title\)/);
  assert.match(mainTs, /tabBtn\.id = tabButtonId\(tab\.id\)/);
});

test('close control is a sibling button and dispatches the host close request', () => {
  // Siblings, never nested inside the tab button.
  assert.match(mainTs, /pill\.appendChild\(tabBtn\);\s*pill\.appendChild\(closeBtn\);/);
  assert.doesNotMatch(mainTs, /tabBtn\.appendChild\(closeBtn\)/);
  assert.match(mainTs, /closeBtn\.tabIndex = -1/);
  assert.match(
    mainTs,
    /closeBtn\.setAttribute\('aria-label', `\$\{current\.strings\.closeTerminal\}: \$\{tab\.title\}`\)/
  );
  const closeClick = /closeBtn\.addEventListener\('click',[\s\S]{0,200}?post\(\{ type: 'close-tab', tabId: tab\.id \}\)/;
  assert.match(mainTs, closeClick, 'close button posts close-tab');
  // Keyboard close (Delete) reuses the same host request; the worker owns
  // process confirmation, so the webview must not add a dialog.
  assert.match(mainTs, /event\.key === 'Delete'[\s\S]{0,400}?post\(\{ type: 'close-tab', tabId \}\)/);
  assert.doesNotMatch(mainTs, /window\.confirm|showInformationMessage/);
});

test('tab strip keyboard navigation: arrows, Home/End, and Ctrl+1-9', () => {
  assert.match(mainTs, /event\.key === 'ArrowRight'/, 'ArrowRight moves between tabs');
  assert.match(mainTs, /event\.key === 'ArrowLeft'/, 'ArrowLeft moves between tabs');
  assert.match(mainTs, /event\.key === 'Home'/, 'Home jumps to the first tab');
  assert.match(mainTs, /event\.key === 'End'/, 'End jumps to the last tab');
  assert.ok(mainTs.includes("&& /^[1-9]$/.test(event.key)"), 'Ctrl+1-9 still switches tabs');
  assert.match(mainTs, /selectTabFromUi\(targetTab\.id\)/, 'Ctrl+1-9 switches to the addressed tab');

  // Arrow navigation must keep focus in the strip (no terminal autofocus) and
  // keep a single tab stop while it moves.
  const navBlock = mainTs.slice(
    mainTs.indexOf("tabListEl.addEventListener('keydown'"),
    mainTs.indexOf("tabAddEl.addEventListener('click'")
  );
  assert.match(navBlock, /buttons\.forEach\(\(btn, i\) => \{\s*btn\.tabIndex = i === nextIndex \? 0 : -1;/);
  assert.match(navBlock, /next\.focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(navBlock, /handle\.focus\(\)/);
});

test('tab bar rebuilds restore natural focus and never autofocus on startup/background exit', () => {
  assert.match(mainTs, /function captureTabBarFocus\(\)/);
  assert.match(mainTs, /function restoreTabBarFocus\(/);
  assert.match(mainTs, /const capturedFocus = captureTabBarFocus\(\)/);
  assert.match(mainTs, /restoreTabBarFocus\(capturedFocus, current\)/);
  // Focus follows the surviving neighbour when the focused tab is closed.
  assert.match(mainTs, /const focusTabId = stillThere \? tabId : current\.activeTabId/);

  // The only autofocus in syncTabs is behind an explicit user-intent flag.
  const syncBody = functionBody(mainTs, 'syncTabs');
  assert.match(syncBody, /if \(pendingFocusTabId === tab\.id\) \{/);
  assert.doesNotMatch(
    syncBody,
    /pane\.handle\.focus\(\);\s*\}\s*else/s,
    'no unconditional pane focus'
  );

  // TerminalView only reclaims focus for a terminal that was already used.
  assert.match(terminalTs, /pendingFocus = everFocused;/);
  assert.doesNotMatch(terminalTs, /pendingFocus = true;/);
});

test('search UI is an in-flow compact row that cannot overlap terminal output', () => {
  assert.match(mainTs, /<div class="search-row" id="search-bar" role="search"/);
  assert.doesNotMatch(mainTs, /class="search-bar"/, 'floating overlay is gone');
  // Rendered between the tab strip and the terminal, not inside it.
  assert.ok(
    mainTs.indexOf('id="search-bar"') > mainTs.indexOf('id="tab-bar"'),
    'search row follows the tab strip'
  );
  assert.ok(
    mainTs.indexOf('id="search-bar"') < mainTs.indexOf('id="terminal-wrap"'),
    'search row precedes the terminal'
  );
  const searchRow = cssBlock('.search-row');
  assert.doesNotMatch(searchRow, /position:\s*absolute/);
  assert.match(searchRow, /flex:\s*0 0 auto/);
  // Opening/closing the row re-fits the terminal.
  assert.match(mainTs, /searchBarEl\.hidden = false;[\s\S]{0,600}?handle\.fit\(\)/);
  assert.match(mainTs, /searchBarEl\.hidden = true;[\s\S]{0,300}?handle\.fit\(\)/);
  // Typing is debounced so each keystroke does not rescan the whole buffer.
  assert.match(mainTs, /const SEARCH_DEBOUNCE_MS = 120;/);
  assert.match(
    mainTs,
    /searchInputEl\.addEventListener\('input', \(\) => \{\s*window\.clearTimeout\(searchDebounceTimer\);\s*searchDebounceTimer = window\.setTimeout/
  );
});

test('search row mirrors the active tab state and does not double-fit on switch', () => {
  const syncBody = functionBody(mainTs, 'syncTabs');
  // A tab switch repopulates the single search row from the newly active pane.
  assert.match(syncBody, /getSearchState\(\)/, 'tab search state is read back');
  assert.match(syncBody, /searchInputEl\.value = searchState\?\.query \?\? ''/);
  assert.match(syncBody, /searchState\.matches > 0/);
  assert.match(syncBody, /searchCountEl\.textContent/);
  // Hidden->visible already refits via the view's observers; no explicit fit.
  assert.doesNotMatch(syncBody, /handle\.fit\(\)/, 'syncTabs never calls fit() directly');
  // The terminal exposes its per-pane search state for the mirrored row.
  assert.match(terminalTs, /getSearchState\(\): \{ query: string; matches: number; index: number \}/);
});

test('changes summary is in flow but the expanded list floats; toggling never refits the terminal', () => {
  // The summary row must stay in the flex flow so the terminal (and its TUI
  // input line) is not covered. The strip therefore sits AFTER .terminal-wrap,
  // not inside it. Only the expanded list floats upward as an overlay, so its
  // show/hide changes no layout height and never refits xterm / resizes the PTY.
  const wrapOpen = mainTs.indexOf('id="terminal-wrap"');
  const stripOpen = mainTs.indexOf('id="changes-strip"');
  assert.ok(stripOpen > wrapOpen, 'changes strip follows the terminal wrap');

  const strip = cssBlock('.changes-strip');
  assert.doesNotMatch(strip, /position:\s*absolute/, 'summary row stays in the layout flow');
  assert.match(strip, /flex:\s*0 0 auto/);
  const list = cssBlock('.changes-list');
  assert.match(list, /position:\s*absolute/, 'expanded list floats as an overlay');
  assert.match(list, /bottom:\s*100%/, 'expanded list floats upward above the summary');

  // Toggle and dismiss handlers must not call fit(): no PTY resize on toggle.
  const toggle = mainTs.slice(
    mainTs.indexOf("changesHeaderEl.addEventListener('click'"),
    mainTs.indexOf("changesClearEl.addEventListener('click'")
  );
  assert.doesNotMatch(toggle, /handle\.fit\(\)/, 'collapse toggle does not refit the terminal');
  const clear = mainTs.slice(
    mainTs.indexOf("changesClearEl.addEventListener('click'"),
    mainTs.indexOf("exitedRestart.addEventListener('click'")
  );
  assert.doesNotMatch(clear, /handle\.fit\(\)/, 'dismiss does not refit the terminal');
  assert.match(
    clear,
    /post\(\{ type: 'dismiss-changes', tabId: state\.activeTabId \}\)/,
    'dismiss notifies the host so ignored files cannot resurrect'
  );

  // The toggle points down when collapsed (expand) and up when expanded
  // (collapse back toward the upward-floating list).
  assert.match(
    mainTs,
    /changesToggleEl\.textContent = collapsed \? '⌄' : '⌃'/,
    'toggle arrow flips down/up with the collapsed state'
  );
  assert.match(
    mainTs,
    /const changesCollapsedByTab = new Map<string, boolean>\(\)/,
    'collapse state is tracked per tab'
  );

  // Clicking into the terminal folds the expanded list back up.
  assert.match(
    mainTs,
    /terminalWrap\.addEventListener\('pointerdown', \(\) => \{[\s\S]{0,300}?changesCollapsedByTab\.set\(tabId, true\);[\s\S]{0,120}?renderChanges\(\);/,
    'pointerdown in the terminal auto-collapses the change list'
  );

  // command-changes is a full replacement: an empty set drops the tab's stored
  // changes and re-renders, hiding the strip after a revert to HEAD.
  const handler = mainTs.slice(
    mainTs.indexOf("case 'command-changes':"),
    mainTs.indexOf("case 'toast':")
  );
  assert.match(handler, /changesByTab\.delete\(message\.tabId\)/, 'empty set clears stored changes');
  assert.match(handler, /renderChanges\(\)/, 'empty set re-renders so the strip hides');
});

test('icon controls are labelled and the status toast is a polite live region', () => {
  for (const control of ['search-prev', 'search-next', 'search-close']) {
    const tag = new RegExp(`<button[^>]*id="${control}"[^>]*aria-label="[^"]+"`);
    assert.match(mainTs, tag, `${control} has a static label`);
  }
  assert.match(mainTs, /searchPrevEl\.setAttribute\('aria-label', strings\.findPrev\)/);
  assert.match(mainTs, /searchNextEl\.setAttribute\('aria-label', strings\.findNext\)/);
  assert.match(mainTs, /searchCloseEl\.setAttribute\('aria-label', strings\.close\)/);
  assert.match(mainTs, /searchInputEl\.setAttribute\('aria-label', strings\.find\)/);

  assert.match(
    mainTs,
    /<div class="toast" id="toast" role="status" aria-live="polite" aria-atomic="true" hidden>/,
    'toast is announced politely'
  );
  assert.match(
    styleCss,
    /\[role='tab'\]:focus-visible/,
    'shared focus ring covers the tab button'
  );
  assert.match(styleCss, /outline: 1px solid var\(--vscode-focusBorder/, 'theme focus token used');
});

test('menu focus never steals from an explicitly focused control', () => {
  assert.match(mainTs, /function focusIsIdle\(\)/);
  assert.match(mainTs, /function restoreFocusIfIdle\(target: HTMLElement \| null\)/);
  const hideBody = functionBody(mainTs, 'hideMenu');
  assert.match(hideBody, /const focusWasInMenu = menuEl\.contains\(document\.activeElement\)/);
  assert.match(hideBody, /if \(!restoreFocus \|\| !focusWasInMenu\)/);
  // Menu activation restores the anchor only when nothing else claimed focus.
  assert.match(
    mainTs,
    /hideMenu\(\);\s*item\.run\(\);[\s\S]{0,200}?restoreFocusIfIdle\(target\)/
  );
  assert.match(mainTs, /openTabContextMenu\(tab, ev\.clientX, ev\.clientY, tabBtn\)/);
});

test('existing interactions stay wired: reorder, typing, tab switching', () => {
  assert.match(mainTs, /attachTabPointerReorder\(pill, current\)/);
  assert.match(mainTs, /post\(\{ type: 'reorder-tabs', tabIds: domIds \}\)/);
  assert.match(mainTs, /onData: \(data\) => post\(\{ type: 'terminal-input', tabId, data \}\)/);
  assert.match(mainTs, /function selectTabFromUi\(tabId: string\)/);
  assert.match(mainTs, /post\(\{ type: 'select-tab', tabId \}\)/);
  // The single-tab case keeps the add button visible.
  assert.doesNotMatch(
    mainTs,
    /current\.tabs\.length <= 1 && !editingTabId/,
    'strip is no longer hidden for a single tab'
  );
});

test('changes summary row is keyboard reachable and announces its expanded state', () => {
  // A role=button div (not a <button>, so the nested × stays legal HTML) with a
  // real tab stop, Enter/Space handling, and a live aria-expanded value.
  assert.match(
    mainTs,
    /<div class="changes-header" id="changes-header" role="button" tabindex="0" aria-expanded="false">/,
    'summary row is a focusable button with an initial collapsed state'
  );
  assert.match(
    mainTs,
    /changesHeaderEl\.setAttribute\('aria-expanded', String\(!collapsed\)\)/,
    'aria-expanded tracks the collapsed state on every render'
  );
  assert.match(
    mainTs,
    /changesHeaderEl\.addEventListener\('keydown', \(event\) => \{[\s\S]{0,240}?event\.key !== ' '\)[\s\S]{0,240}?toggleChanges\(\);/,
    'Enter/Space on the header toggles the list'
  );
  assert.match(mainTs, /function toggleChanges\(\): void \{/, 'toggle logic is shared by click and key');
  // The toggle glyph is no longer hidden from assistive tech.
  assert.doesNotMatch(
    mainTs,
    /id="changes-toggle" aria-hidden="true"/,
    'toggle glyph is exposed (not aria-hidden)'
  );
  assert.match(
    styleCss,
    /\[role='button'\]:focus-visible/,
    'the summary button has a visible focus ring'
  );
});

test('expanded list forwards wheel to the terminal when it has no own scrollbar', () => {
  assert.match(
    mainTs,
    /changesChipsEl\.addEventListener\(\s*'wheel',/,
    'the floating list has a wheel listener'
  );
  assert.match(
    mainTs,
    /changesChipsEl\.scrollHeight <= changesChipsEl\.clientHeight/,
    'forwarding only happens when the list itself cannot scroll'
  );
  assert.match(
    mainTs,
    /querySelector<HTMLElement>\('\.codium-terminal-screen'\)/,
    'wheel is replayed on xterm screen (where TerminalView binds its handler)'
  );
  assert.match(
    mainTs,
    /new WheelEvent\('wheel', \{[\s\S]{0,300}?deltaY: event\.deltaY/,
    'a DOM WheelEvent preserves the delta without any fit/resize'
  );
  const wheel = mainTs.slice(
    mainTs.indexOf("changesChipsEl.addEventListener("),
    mainTs.indexOf("{ passive: false }", mainTs.indexOf("changesChipsEl.addEventListener("))
  );
  assert.doesNotMatch(wheel, /handle\.fit\(\)/, 'wheel forwarding never refits the terminal');
});

test('toast folds an expanded list so it cannot cover the final row', () => {
  const toast = functionBody(mainTs, 'showToast');
  assert.match(
    toast,
    /if \(tabId && !isChangesCollapsed\(tabId\)\) \{\s*changesCollapsedByTab\.set\(tabId, true\);\s*renderChanges\(\);/,
    'showToast collapses an expanded list before displaying'
  );
  assert.doesNotMatch(toast, /handle\.fit\(\)/, 'toast collapse does not resize the PTY');
});

test('Ctrl/Cmd+1-9 scrolls the chosen pill into view without refitting on background refresh', () => {
  assert.match(mainTs, /function revealTabInStrip\(tabId: string\): void \{/);
  assert.match(
    mainTs,
    /findPill\(tabId\)\?\.scrollIntoView\(\{ block: 'nearest', inline: 'nearest' \}\)/,
    'pill is revealed with nearest-scroll'
  );
  const select = functionBody(mainTs, 'selectTabFromUi');
  assert.match(select, /revealTabInStrip\(tabId\)/, 'user-initiated selection reveals the pill');
  const render = functionBody(mainTs, 'renderTabBar');
  assert.doesNotMatch(render, /scrollIntoView/, 'background tab-bar renders never move the strip');
});

test('focus is restored after dismiss, restart, and change-row click', () => {
  const clear = mainTs.slice(
    mainTs.indexOf("changesClearEl.addEventListener('click'"),
    mainTs.indexOf("exitedRestart.addEventListener('click'")
  );
  assert.match(clear, /restoreFocusIfIdle\(null\)/, 'dismiss hands focus back to the terminal');
  assert.match(
    mainTs,
    /if \(wasVisible && exitedEl\.hidden\) \{\s*restoreFocusIfIdle\(null\);/,
    'restart/launch restores focus when the overlay hides'
  );
  assert.match(
    mainTs,
    /row\.addEventListener\('click', \(\) => \{[\s\S]{0,300}?restoreFocusIfIdle\(null\)/,
    'change-row click returns focus unless the host claimed it'
  );
});

test('expanded list is height-capped for very short panels', () => {
  const list = cssBlock('.changes-list');
  assert.match(
    list,
    /max-height:\s*min\(132px,\s*calc\(100vh - 120px\)\)/,
    'overlay never crosses the tab strip in a short window'
  );
});

test('supplemental overflow actions stay out of the webview shell', () => {
  // Removed view/title overflow actions: workspace context, open output in
  // editor, multiline draft, and rename.
  assert.doesNotMatch(mainTs, /id="draft-drawer"/, 'no multiline draft drawer');
  assert.doesNotMatch(mainTs, /tab-rename-input/, 'no inline tab rename input');
  assert.doesNotMatch(mainTs, /'pick-workspace-context'/, 'no workspace context picker');
  assert.doesNotMatch(mainTs, /'open-in-editor'/, 'no open-output-in-editor action');
  assert.doesNotMatch(mainTs, /'insert-into-editor'/, 'no insert-into-editor action');
  assert.doesNotMatch(mainTs, /'insert-text'/, 'no terminal-selection-as-file insert');
  assert.doesNotMatch(mainTs, /'terminal-insert'/, 'no raw terminal-insert path');

  // Core plumbing is still wired: close, clipboard, find, and reorder.
  assert.match(mainTs, /post\(\{ type: 'close-tab', tabId: tab\.id \}\)/);
  assert.match(mainTs, /post\(\{ type: 'paste-clipboard' \}\)/);
  assert.match(mainTs, /post\(\{ type: 'copy', text \}\)/);
  assert.match(mainTs, /toggleSearch\(true\)/);
  assert.match(mainTs, /post\(\{ type: 'reorder-tabs', tabIds: domIds \}\)/);
});
