import { renderToStaticMarkup } from 'react-dom/server';
import { SendMailViewPreviewPdfIframe } from '../SendMailViewPreviewPdfIframe';

/** Verify that callers cannot relax the sandbox on a document preview. */
it('isolates the HTML preview even if extra iframe attributes are supplied', () => {
  const props = { srcDoc: '<p>Invoice</p>', sandbox: 'allow-scripts' };
  const view = renderToStaticMarkup(
    <SendMailViewPreviewPdfIframe {...props} />,
  );

  expect(view).toContain('sandbox=""');
  expect(view).toContain('srcDoc="&lt;p&gt;Invoice&lt;/p&gt;"');
});
