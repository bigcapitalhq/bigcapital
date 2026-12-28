import { css } from '@emotion/css';
import clsx from 'classnames';

interface SendMailViewPreviewPdfIframeProps {
  srcDoc?: string;
  className?: string;
}

/**
 * Isolates document previews from the app and disables scripts in the frame.
 */
export const SendMailViewPreviewPdfIframe = ({
  srcDoc,
  className,
}: SendMailViewPreviewPdfIframeProps) => {
  return (
    <iframe
      title={'invoice-pdf-preview'}
      sandbox=""
      srcDoc={srcDoc}
      className={clsx(
        css`
          height: 1123px;
          width: 794px;
          border: 0;
          border-radius: 5px;
          box-shadow: 0 10px 15px rgba(0, 0, 0, 0.05);
          margin: 0 auto;
        `,
        className,
      )}
    />
  );
};
