// @ts-nocheck
import printValue from '../printValue';

export const locale = {
  mixed: {
    default: '${path} är ogiltigt',
    required: '${path} är ett obligatoriskt fält',
    oneOf: '${path} måste vara ett av följande värden: ${values}',
    notOneOf: '${path} får inte vara ett av följande värden: ${values}',
    notType: ({ path, type, value, originalValue }) => {
      let isCast = originalValue != null && originalValue !== value;
      let msg =
        `${path} måste ha typen \`${type}\`, ` +
        `men det slutliga värdet var: \`${printValue(value, true)}\`` +
        (isCast
          ? ` (omvandlat från värdet \`${printValue(originalValue, true)}\`).`
          : '.');

      if (value === null) {
        msg += `\n Om "null" är avsett som ett tomt värde ska du se till att markera schemat som \`.nullable()\``;
      }

      return msg;
    },
    defined: '${path} måste vara definierat',
  },
  string: {
    length: '${path} måste vara exakt ${length} tecken',
    min: '${path} måste vara minst ${min} tecken',
    max: '${path} får vara högst ${max} tecken',
    matches: '${path} måste matcha följande: "${regex}"',
    email: '${path} måste vara en giltig e-postadress',
    url: '${path} måste vara en giltig URL',
    trim: '${path} måste vara en trimmad sträng',
    lowercase: '${path} måste vara en sträng med små bokstäver',
    uppercase: '${path} måste vara en sträng med stora bokstäver',
  },
  number: {
    min: '${path} måste vara större än eller lika med ${min}',
    max: '${path} måste vara mindre än eller lika med ${max}',
    lessThan: '${path} måste vara mindre än ${less}',
    moreThan: '${path} måste vara större än ${more}',
    notEqual: '${path} får inte vara lika med ${notEqual}',
    positive: '${path} måste vara ett positivt tal',
    negative: '${path} måste vara ett negativt tal',
    integer: '${path} måste vara ett heltal',
  },
  date: {
    min: 'Fältet ${path} måste vara senare än ${min}',
    max: 'Fältet ${path} måste vara tidigare än ${max}',
  },
  boolean: {},
  object: {
    noUnknown:
      'Fältet ${path} får inte innehålla nycklar som inte anges i objektstrukturen',
  },
  array: {
    min: 'Fältet ${path} måste ha minst ${min} objekt',
    max: 'Fältet ${path} får ha högst ${max} objekt',
  },
};
