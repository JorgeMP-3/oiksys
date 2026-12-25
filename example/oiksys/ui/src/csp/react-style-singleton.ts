/* A replacement for react-style-singleton that works with the shell's CSP (style-src 'self', without 'unsafe-inline').
   Radix locks the page's scroll with react-remove-scroll, which adds a <style> to <head>: the CSP rejects it. This
   module has the same API but applies the CSS with a constructed stylesheet (CSSOM, document.adoptedStyleSheets), which
   the CSP does not block. The Vite template (vite.mjs) puts it in place of the original package with an alias. */
import * as React from "react";

type Sheet = { add(style: string): void; remove(): void };

export const stylesheetSingleton = (): Sheet => {
  let counter = 0;
  let sheet: CSSStyleSheet | null = null;
  return {
    add(style) {
      if (counter === 0 && typeof document !== "undefined") {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(style);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
      counter++;
    },
    remove() {
      counter--;
      if (!counter && sheet) {
        const done = sheet;
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== done);
        sheet = null;
      }
    },
  };
};

export const styleHookSingleton = () => {
  const sheet = stylesheetSingleton();
  return (styles: string, isDynamic?: boolean) => {
    React.useEffect(() => {
      sheet.add(styles);
      return () => sheet.remove();
    }, [styles && isDynamic]);
  };
};

export const styleSingleton = () => {
  const useStyle = styleHookSingleton();
  const Sheet = ({ styles, dynamic }: { styles: string; dynamic?: boolean }) => {
    useStyle(styles, dynamic);
    return null;
  };
  return Sheet;
};
