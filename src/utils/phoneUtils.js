/**
 * Shared international Telegram phone normalization & validation helpers.
 * Mirrors Discord_Hub/src/services/fastJoinService.js so desktop inputs and
 * bot modals behave identically.
 */

export const TELEGRAM_COUNTRIES = {
  UA: {
    code: 'UA',
    label: 'UA +380',
    name: 'Украина',
    dialCode: '+380',
    digitsPrefix: '380',
    localLengths: [9],
    stripLeadingZero: true,
    example: '+380991234567'
  },
  RU: {
    code: 'RU',
    label: 'RU +7',
    name: 'Россия',
    dialCode: '+7',
    digitsPrefix: '7',
    altNationalPrefix: '8',
    localLengths: [10],
    stripLeadingZero: false,
    example: '+79991234567'
  },
  KZ: {
    code: 'KZ',
    label: 'KZ +7',
    name: 'Казахстан',
    dialCode: '+7',
    digitsPrefix: '7',
    altNationalPrefix: '8',
    localLengths: [10],
    stripLeadingZero: false,
    example: '+77011234567'
  },
  BY: {
    code: 'BY',
    label: 'BY +375',
    name: 'Беларусь',
    dialCode: '+375',
    digitsPrefix: '375',
    altNationalPrefix: '80',
    localLengths: [9],
    stripLeadingZero: false,
    example: '+375291234567'
  },
  PL: {
    code: 'PL',
    label: 'PL +48',
    name: 'Польша',
    dialCode: '+48',
    digitsPrefix: '48',
    localLengths: [9],
    stripLeadingZero: false,
    example: '+48501234567'
  },
  DE: {
    code: 'DE',
    label: 'DE +49',
    name: 'Германия',
    dialCode: '+49',
    digitsPrefix: '49',
    localLengths: [10, 11],
    stripLeadingZero: true,
    example: '+4915112345678'
  },
  OTHER: {
    code: 'OTHER',
    label: 'OTHER +',
    name: 'Другая страна',
    dialCode: '+',
    digitsPrefix: '',
    localLengths: null,
    stripLeadingZero: false,
    example: '+14155552671'
  }
};

export function normalizeTelegramPhone(raw, countryCode = 'UA') {
  const code = String(countryCode || 'UA').toUpperCase();
  const country = TELEGRAM_COUNTRIES[code] || TELEGRAM_COUNTRIES.OTHER;

  const stripped = String(raw || '')
    .replace(/[\s\-().\u00A0]+/g, '')
    .trim();

  if (!stripped || stripped === '+' || stripped === country.dialCode) {
    return { empty: true, valid: true, value: null };
  }

  if (!/^\+?\d+$/.test(stripped)) {
    return {
      empty: false,
      valid: false,
      value: null,
      error: `Допустимы только цифры и ведущий знак "+". Пример: ${country.example}`,
      example: country.example
    };
  }

  if (country.code === 'OTHER') {
    const candidate = stripped.startsWith('+') ? stripped : `+${stripped}`;
    if (!/^\+[1-9]\d{6,14}$/.test(candidate)) {
      return {
        empty: false,
        valid: false,
        value: null,
        error: `Введите номер в международном формате E.164 (7–15 цифр). Пример: ${country.example}`,
        example: country.example
      };
    }
    return { empty: false, valid: true, value: candidate };
  }

  let localDigits = null;
  if (stripped.startsWith('+')) {
    if (!stripped.startsWith(country.dialCode)) {
      return {
        empty: false,
        valid: false,
        value: null,
        error: `Номер не соответствует выбранной стране (${country.name}, ${country.dialCode}). Пример: ${country.example}`,
        example: country.example
      };
    }
    localDigits = stripped.slice(country.dialCode.length);
  } else if (
    stripped.startsWith(country.digitsPrefix) &&
    country.localLengths.includes(stripped.length - country.digitsPrefix.length)
  ) {
    localDigits = stripped.slice(country.digitsPrefix.length);
  } else if (
    country.altNationalPrefix &&
    stripped.startsWith(country.altNationalPrefix) &&
    country.localLengths.includes(stripped.length - country.altNationalPrefix.length)
  ) {
    localDigits = stripped.slice(country.altNationalPrefix.length);
  } else if (
    country.stripLeadingZero &&
    stripped.startsWith('0') &&
    country.localLengths.includes(stripped.length - 1)
  ) {
    localDigits = stripped.slice(1);
  } else if (country.localLengths.includes(stripped.length)) {
    localDigits = stripped;
  } else {
    return {
      empty: false,
      valid: false,
      value: null,
      error: `Неверная длина номера для ${country.name} (${country.dialCode}). Пример: ${country.example}`,
      example: country.example
    };
  }

  if (!country.localLengths.includes(localDigits.length)) {
    return {
      empty: false,
      valid: false,
      value: null,
      error: `Неверная длина номера для ${country.name} (${country.dialCode}). Пример: ${country.example}`,
      example: country.example
    };
  }

  return {
    empty: false,
    valid: true,
    value: `${country.dialCode}${localDigits}`
  };
}
