import { IFilterRole } from './DynamicFilter.types';
import { DynamicFilterFilterRoles } from './DynamicFilterFilterRoles';
import { FIELD_TYPE } from './constants';

export interface IDynamicFilterSearchResponseMeta {
  searchKeyword: string;
}

const NUMERIC_KEYWORD_RE = /^-?\d+(\.\d+)?$/;

export class DynamicFilterSearch extends DynamicFilterFilterRoles {
  private searchKeyword: string;

  /**
   * Constructor method.
   * @param {string} searchKeyword - Search keyword.
   */
  constructor(searchKeyword: string) {
    super();
    this.searchKeyword = searchKeyword;
  }

  /**
   * On initialize the dynamic filter.
   */
  public onInitialize() {
    this.filterRoles = this.getModelSearchFilterRoles(this.searchKeyword);
    super.onInitialize();
  }

  /**
   * Builds database query of search roles, returning a no-match clause when
   * no search role is compatible with the search keyword (for example, a
   * non-numeric keyword against a model with only numeric search fields).
   */
  public buildQuery() {
    if (this.filterRoles.length === 0) {
      return (builder) => {
        builder.whereRaw('1 = 0');
      };
    }
    return super.buildQuery();
  }

  /**
   * Retrieve the filter roles from model search roles.
   * Skips numeric fields when the keyword is not a valid number so databases
   * like MariaDB do not coerce non-numeric strings to 0.
   * @param {string} searchKeyword
   * @returns {IFilterRole[]}
   */
  private getModelSearchFilterRoles(searchKeyword: string): IFilterRole[] {
    const model = this.getModel();
    const isNumeric = NUMERIC_KEYWORD_RE.test(searchKeyword.trim());

    return model.searchRoles
      .filter((searchRole) => {
        const field = model.getField(searchRole.fieldKey);
        if (field?.fieldType === FIELD_TYPE.NUMBER && !isNumeric) {
          return false;
        }
        return true;
      })
      .map((searchRole, index) => ({
        ...searchRole,
        value: searchKeyword,
        index: index + 1,
      }));
  }

  /**
   * Sets the response meta.
   */
  setResponseMeta() {
    this.responseMeta = {
      searchKeyword: this.searchKeyword,
    };
  }

  /**
   * Retrieves the response meta.
   * @returns {IDynamicFilterSearchResponseMeta}
   */
  public getResponseMeta(): IDynamicFilterSearchResponseMeta {
    return {
      searchKeyword: this.searchKeyword,
    };
  }
}
