const newsletterForm = document.querySelector('#newsletter-form');
if (newsletterForm) {
  newsletterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    newsletterForm.reset();
    document.querySelector('.newsletter-status').textContent = 'Demonstração: seu e-mail não foi enviado.';
  });
}

const menuToggle = document.querySelector('.mobile-menu-toggle');
const primaryNavigation = document.querySelector('#primary-navigation');
if (menuToggle && primaryNavigation) {
  const closeMenu = () => {
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Abrir menu');
    menuToggle.closest('.left-nav').classList.remove('menu-open');
  };
  menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Abrir menu' : 'Fechar menu');
    menuToggle.closest('.left-nav').classList.toggle('menu-open', !isOpen);
  });
  primaryNavigation.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeMenu);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });
}

const contactForm = document.querySelector('#formulario');
if (contactForm) {
  contactForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const notice = contactForm.querySelector('.notice');
    notice.textContent = 'Obrigado! Esta mensagem ficou apenas nesta demonstração e não foi enviada à clínica.';
    contactForm.reset();
  });
}

const authTabs = document.querySelectorAll('[data-auth-tab]');
const authTitle = document.querySelector('#auth-title');
const authDescription = document.querySelector('#auth-description');
authTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const mode = tab.dataset.authTab;
    authTabs.forEach((item) => {
      const selected = item === tab;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-selected', String(selected));
    });
    document.querySelectorAll('[data-auth-form]').forEach((form) => {
      form.hidden = form.dataset.authForm !== mode;
    });
    document.querySelector('#auth-status').textContent = '';
    authTitle.textContent = mode === 'login' ? 'Que bom ter você de volta.' : 'Vamos criar sua conta.';
    authDescription.textContent = mode === 'login'
      ? 'Entre para acompanhar os pedidos de consulta.'
      : 'Preencha seus dados para acessar sua área do cliente.';
  });
});

function startDemoSession(name, email) {
  sessionStorage.setItem('pawlux-client-name', name);
  sessionStorage.setItem('pawlux-client-email', email);
  window.location.href = 'client.html';
}

const loginForm = document.querySelector('#login-form');
if (loginForm) {
  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = new FormData(loginForm).get('email').toString().trim();
    const name = email.split('@')[0].replace(/[._-]+/g, ' ');
    startDemoSession(name || 'amigo', email);
  });
}

const registerForm = document.querySelector('#register-form');
if (registerForm) {
  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(registerForm);
    const password = data.get('password').toString();
    const confirmation = data.get('confirm-password').toString();
    const status = document.querySelector('#auth-status');
    if (password !== confirmation) {
      status.textContent = 'As senhas não correspondem. Confira os dois campos.';
      return;
    }
    startDemoSession(data.get('name').toString().trim(), data.get('email').toString().trim());
  });
}

const clientPage = document.querySelector('#client-page');
if (loginForm && sessionStorage.getItem('pawlux-client-email')) {
  window.location.replace('client.html');
}

if (clientPage) {
  const email = sessionStorage.getItem('pawlux-client-email');
  if (!email) {
    window.location.replace('account.html');
  } else {
    const name = sessionStorage.getItem('pawlux-client-name') || 'amigo';
    clientPage.hidden = false;
    document.querySelector('#client-name').textContent = name;
    document.querySelector('#client-email').textContent = email;
    document.querySelector('#client-sidebar-name').textContent = name;
    const appointmentList = document.querySelector('#appointments-list');
    const appointments = JSON.parse(sessionStorage.getItem('pawlux-appointments') || '[]');
    if (appointments.length === 0) {
      const emptyState = document.createElement('p');
      emptyState.className = 'appointment-empty';
      emptyState.textContent = 'Nenhum pedido de horário nesta sessão.';
      appointmentList.append(emptyState);
    } else {
      appointments.forEach((appointment) => {
        const card = document.createElement('article');
        card.className = 'appointment-record';
        const details = document.createElement('div');
        const pet = document.createElement('b');
        pet.textContent = appointment.pet;
        const summary = document.createElement('p');
        summary.textContent = `${appointment.species} · ${appointment.service}${appointment.location ? ` · ${appointment.location}` : ''}`;
        const date = document.createElement('span');
        date.textContent = `${appointment.date} · ${appointment.period}`;
        const status = document.createElement('small');
        status.textContent = 'Pedido de demonstração · ainda não enviado à clínica';
        details.append(pet, summary, date, status);
        card.append(details);
        appointmentList.append(card);
      });
    }
    document.querySelector('#logout-button').addEventListener('click', () => {
      sessionStorage.removeItem('pawlux-client-name');
      sessionStorage.removeItem('pawlux-client-email');
      window.location.replace('account.html');
    });
  }
}

const appointmentForm = document.querySelector('#appointment-form');
if (appointmentForm) {
  const dateInput = appointmentForm.elements.namedItem('date');
  const today = new Date();
  const localToday = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-');
  dateInput.min = localToday;

  appointmentForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(appointmentForm);
    const date = new Date(`${data.get('date')}T12:00:00`).toLocaleDateString('pt-BR');
    const request = {
      pet: data.get('pet').toString().trim(),
      species: data.get('species').toString(),
      service: data.get('service').toString(),
      date,
      period: data.get('period').toString(),
      location: data.get('location').toString().trim()
    };
    const appointments = JSON.parse(sessionStorage.getItem('pawlux-appointments') || '[]');
    appointments.push(request);
    sessionStorage.setItem('pawlux-appointments', JSON.stringify(appointments));
    appointmentForm.reset();
    dateInput.min = localToday;
    document.querySelector('#appointment-status').textContent =
      'Pedido de demonstração salvo nesta aba. Ele não foi enviado à clínica e o horário ainda não está confirmado.';
  });
}
