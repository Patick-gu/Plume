import { useMemo } from 'react';
import katex from 'katex';

interface FormulaMatematicaProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

/**
 * Renderiza expressões matemáticas em LaTeX usando KaTeX.
 * Memoizado para evitar re-parseamento em atualizações de alta frequência.
 */
export function FormulaMatematica({
  latex,
  displayMode = false,
  className = '',
}: FormulaMatematicaProps) {
  const html = useMemo(() => {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  }, [latex, displayMode]);

  return (
    <span
      className={`inline-block max-w-full overflow-x-auto align-middle ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
