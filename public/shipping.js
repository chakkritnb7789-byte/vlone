const shippingLabels = {
  personal: ['ข้อมูลส่วนตัว','Personal details'], credentials: ['ข้อมูลบัญชี','Account details'],
  recipient: ['ผู้รับสินค้า','Recipient'], shippingTitle: ['ที่อยู่จัดส่ง','Shipping address'],
  firstName: ['ชื่อ','First name'], lastName: ['นามสกุล','Last name'], phone: ['เบอร์มือถือ','Mobile number'],
  confirmPassword: ['ยืนยันรหัสผ่าน','Confirm password'], show: ['แสดง','Show'], hide: ['ซ่อน','Hide'],
  house: ['บ้านเลขที่','House number'], building: ['อาคาร ชั้น ห้อง','Building, floor, unit'],
  village: ['หมู่บ้าน','Village'], moo: ['หมู่ที่','Moo'], soi: ['ซอย','Soi'], road: ['ถนน','Road'],
  province: ['จังหวัด','Province'], district: ['อำเภอ / เขต','District'],
  subdistrict: ['ตำบล / แขวง','Subdistrict'], postalCode: ['รหัสไปรษณีย์','Postal code'],
  choose: ['เลือก','Select'], optionalField: ['ไม่บังคับ','Optional'],
  editShipping: ['แก้ไขข้อมูลส่วนตัวและที่อยู่จัดส่ง','Edit profile and shipping address'],
  saveProfile: ['บันทึกข้อมูล','Save changes'], cancelEdit: ['ยกเลิก','Cancel'],
  completeProfile: ['กรุณาเพิ่มเบอร์มือถือและที่อยู่จัดส่ง','Add your mobile number and shipping address.'],
  passwordMismatch: ['รหัสผ่านไม่ตรงกัน','Passwords do not match.'],
  requiredField: ['กรุณากรอกหรือเลือกข้อมูลนี้','This field is required.'],
  phoneError: ['กรอกเบอร์มือถือไทย 10 หลัก เช่น 0812345678','Enter a 10-digit Thai mobile number, e.g. 0812345678.'],
  postalError: ['กรอกรหัสไปรษณีย์ 5 หลัก','Enter a five-digit postal code.'],
  postalHelp: ['แก้ไขได้ตามพื้นที่นำจ่าย','Edit if your delivery area uses a different code.'],
  orderOnly: ['การเปลี่ยนข้อมูลที่นี่มีผลเฉพาะคำสั่งซื้อนี้','Changes here apply to this order only.'],
};
for (const [key, [th, en]] of Object.entries(shippingLabels)) {
  I18N.th[key] = th;
  I18N.en[key] = en;
}

function inputField(key, attributes, optional = false, help = '') {
  const label = t(key) + (optional ? ` <small>(${t('optionalField')})</small>` : '');
  return `<label>${label}<input name="${key}" ${attributes} ${optional ? '' : 'required'} aria-describedby="err-${key}">
    ${help ? `<small>${help}</small>` : ''}<span class="field-error" id="err-${key}"></span></label>`;
}

function passwordField(key, register) {
  return `<div><label for="${key}">${t(key)}</label><div class="secret-input">
    <input id="${key}" type="password" name="${key}" required maxlength="256" aria-describedby="err-${key}"
      autocomplete="${register ? 'new-password' : 'current-password'}" ${register ? 'minlength="8"' : ''}>
    <button type="button" data-password="${key}" aria-controls="${key}">${t('show')}</button></div>
    ${register && key === 'password' ? `<small>${t('minimum')}</small>` : ''}
    <span class="field-error" id="err-${key}"></span></div>`;
}

function customerFields(mode) {
  const register = mode === 'register';
  const checkout = mode === 'checkout';
  const area = key => `<label>${t(key)}<select name="${key}" required aria-describedby="err-${key}"></select>
    <span class="field-error" id="err-${key}"></span></label>`;
  const email = inputField('email', 'type="email" maxlength="254" autocomplete="email"');
  return `<fieldset><legend>${t(checkout ? 'recipient' : 'personal')}</legend>
    <div class="field-grid">
      ${inputField('firstName','maxlength="60" autocomplete="given-name"')}
      ${inputField('lastName','maxlength="60" autocomplete="family-name"')}
      ${inputField('phone','type="tel" inputmode="numeric" maxlength="10" autocomplete="tel-national" placeholder="0812345678"')}
      ${checkout ? email : ''}
    </div></fieldset>
    ${register ? `<fieldset><legend>${t('credentials')}</legend>${email}
      <div class="field-grid">${passwordField('password',true)}${passwordField('confirmPassword',true)}</div></fieldset>` : ''}
    <fieldset><legend>${t('shippingTitle')}</legend><div class="field-grid">
      ${inputField('house','maxlength="80" autocomplete="address-line1"')}
      ${inputField('building','maxlength="100" autocomplete="address-line2"',true)}
      ${inputField('village','maxlength="80"',true)}
      ${inputField('moo','maxlength="20"',true)}
      ${inputField('soi','maxlength="80"',true)}
      ${inputField('road','maxlength="80"',true)}
      ${area('province')}${area('district')}${area('subdistrict')}
      ${inputField('postalCode','inputmode="numeric" maxlength="5" autocomplete="postal-code"',false,t('postalHelp'))}
    </div></fieldset>`;
}

function markField(form, key, message) {
  const input = form.elements.namedItem(key);
  if (!input) return;
  input.setAttribute('aria-invalid', String(Boolean(message)));
  form.querySelector('#err-' + key).textContent = message;
}

function validateCustomer(form) {
  let first;
  for (const input of form.querySelectorAll('input,select')) {
    const key = input.name;
    let error = '';
    if (input.required && !input.value.trim()) error = 'requiredField';
    else if (key === 'phone' && !/^0[689]\d{8}$/.test(input.value)) error = 'phoneError';
    else if (key === 'postalCode' && !/^[1-9]\d{4}$/.test(input.value)) error = 'postalError';
    else if (key === 'confirmPassword' && input.value !== form.elements.password.value) error = 'passwordMismatch';
    else if (input.minLength > 0 && input.value.length < input.minLength) error = 'minimum';
    else if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) error = 'invalidInput';
    markField(form, key, error ? t(error) : '');
    if (error) first ??= input;
  }
  first?.focus();
  return !first;
}

function setupCustomerForm(form) {
  form.noValidate = true;
  form.oninput = event => markField(form, event.target.name, '');
  for (const button of form.querySelectorAll('[data-password]')) {
    button.onclick = () => {
      const input = form.elements.namedItem(button.dataset.password);
      const reveal = input.type === 'password';
      input.type = reveal ? 'text' : 'password';
      button.textContent = t(reveal ? 'hide' : 'show');
      button.setAttribute('aria-pressed', String(reveal));
    };
  }
}

let areaRequest;
async function fillAddress(form, user, saved) {
  areaRequest ??= requestJson('/api/shipping/areas');
  const provinces = await areaRequest;
  const fields = form.elements;
  const data = saved ?? {};
  for (const input of form.querySelectorAll('input')) {
    if (input.type === 'password') continue;
    input.value = data[input.name] ?? '';
  }
  if (fields.email) fields.email.value = user?.email ?? '';
  if (user && !saved) {
    const [first, ...rest] = user.name.split(/\s+/);
    fields.firstName.value = first;
    fields.lastName.value = rest.join(' ');
  }
  function options(select, rows, value) {
    select.replaceChildren(new Option(t('choose') + ' ' + t(select.name), ''));
    for (const row of [...rows].sort((a,b) => a[LANG].localeCompare(b[LANG], LANG))) {
      select.add(new Option(row[LANG], row.id));
    }
    select.disabled = !rows.length;
    select.value = value || '';
    markField(form, select.name, '');
  }
  const districts = () => provinces.find(p => p.id === fields.province.value)?.children || [];
  const subdistricts = () => districts().find(d => d.id === fields.district.value)?.children || [];
  options(fields.province, provinces, data.province);
  options(fields.district, districts(), data.district);
  options(fields.subdistrict, subdistricts(), data.subdistrict);
  fields.province.onchange = () => {
    options(fields.district, districts());
    fields.district.onchange();
  };
  fields.district.onchange = () => {
    options(fields.subdistrict, subdistricts());
    fields.subdistrict.onchange();
  };
  fields.subdistrict.onchange = () => {
    fields.postalCode.value = subdistricts().find(s => s.id === fields.subdistrict.value)?.zip || '';
    markField(form, 'postalCode', '');
  };
}
