import React, { useContext } from 'react';
import TableContext from './TableContext';

export default function TablePage() {
  const {
    table: { page },
    props: {
      loading,
      TableRowsRenderer,
      TableLoadingRenderer,
      TableNoResultsRowRenderer,
    },
  } = useContext(TableContext);

  if (loading) {
    return <TableLoadingRenderer />;
  }
  if (page.length === 0) {
    return <TableNoResultsRowRenderer />;
  }
  return <TableRowsRenderer />;
}
