import { parseDateText, todayIso } from '../../lib/util/dateText.js';

const validator = {};
const rules = {
  email: {
    handler(value) {
      if (value === null || value === undefined || value === '') return true;
      // eslint-disable no-useless-escape
      const re =
        /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
      return re.test(String(value).toLowerCase());
    },
    errorMessage: 'Invalid email'
  },
  number: {
    handler(value) {
      if (value === null || value === undefined || value === '') {
        return true;
      }

      // Allowing integer and float
      return !Number.isNaN(value);
    },
    errorMessage: 'Invalid number'
  },
  notEmpty: {
    handler(value) {
      return value !== null && value !== undefined && value.length !== 0;
    },
    errorMessage: 'This field can not be empty'
  },
  noWhiteSpace: {
    handler(value) {
      return !/\s/g.test(value);
    },
    errorMessage: 'No whitespace allowed'
  },
  noSpecialChar: {
    handler(value) {
      return !/[`!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~]/.test(value);
    },
    errorMessage: 'No special character allowed'
  },
  // A real date, typed as DD-MM-YYYY (or YYYY-MM-DD)
  date: {
    handler(value) {
      if (value === null || value === undefined || value === '') return true;
      return parseDateText(value) !== null;
    },
    errorMessage: 'Enter a valid date (DD-MM-YYYY)'
  },
  notInFuture: {
    handler(value) {
      if (value === null || value === undefined || value === '') return true;
      const iso = parseDateText(value);
      return iso === null || iso <= todayIso();
    },
    errorMessage: 'This date can not be in the future'
  }
};

validator.addRule = (key, handler, message) => {
  rules[key] = {
    handler,
    errorMessage: message
  };
};

validator.removeRule = (key) => {
  delete rules[key];
};

validator.getRule = (key) => rules[key];

export { validator };
