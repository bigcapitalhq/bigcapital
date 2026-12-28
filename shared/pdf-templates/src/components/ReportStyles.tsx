/**
 * Keep report selectors intact without letting CSS terminate the HTML style element.
 */
export function ReportStyles({ css }: { css: string }) {
  // React 18 escapes quotes in text children, which breaks CSS attribute selectors.
  const stylesheet = { __html: css.replace(/</g, '\\3c ') };
  return <style dangerouslySetInnerHTML={stylesheet} />;
}
