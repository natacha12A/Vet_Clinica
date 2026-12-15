
const API_URL = 'http://localhost:3000';
const authTokenKey = 'pawlux-auth-token';
const themeStorageKey = 'pawlux-theme';
const themeToggle = document.createElement('button');
const topActions = document.querySelector('.top-actions');

themeToggle.type = 'button';
themeToggle.className = 'theme-toggle';
themeToggle.addEventListener('click', () => {
  const isDark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  themeToggle.textContent = isDark ? '☀' : '☾';
  themeToggle.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
  themeToggle.setAttribute('aria-pressed', String(isDark));
  themeToggle.title = isDark ? 'Ativar tema claro' : 'Ativar tema escuro';

  try {
    localStorage.setItem(themeStorageKey, isDark ? 'dark' : 'light');
  } catch {
    // Theme changes still work for this page when browser storage is unavailable.
  }
});

if (topActions) {
  const isDark = document.documentElement.dataset.theme === 'dark';
  themeToggle.textContent = isDark ? '☀' : '☾';
  themeToggle.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
  themeToggle.setAttribute('aria-pressed', String(isDark));
  themeToggle.title = isDark ? 'Ativar tema claro' : 'Ativar tema escuro';
  topActions.append(themeToggle);
}

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = sessionStorage.getItem(authTokenKey);

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  if (response.status === 204) return null;

  const responseText = await response.text();
  let result = {};

  if (responseText) {
    try {
      result = JSON.parse(responseText);
    } catch {
      throw new ApiError(
        'O servidor retornou uma resposta inválida.',
        response.status
      );
    }
  }

  if (!response.ok) {
    throw new ApiError(
      result.error || 'Não foi possível concluir a solicitação.',
      response.status
    );
  }

  return result;
}

function showError(element, error) {
  element.textContent = error instanceof Error
    ? error.message
    : 'Ocorreu um erro. Tente novamente.';
}

function saveAuth(data) {
  sessionStorage.setItem(authTokenKey, data.token);
  sessionStorage.setItem('pawlux-client-name', data.user.name);
  sessionStorage.setItem('pawlux-client-email', data.user.email);
}

function clearAuth() {
  sessionStorage.removeItem(authTokenKey);
  sessionStorage.removeItem('pawlux-client-name');
  sessionStorage.removeItem('pawlux-client-email');
}

// =====================================
// NEWSLETTER
// =====================================

const newsletterForm = document.querySelector('#newsletter-form');

if (newsletterForm) {
  newsletterForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const status = document.querySelector('.newsletter-status');
    const email = newsletterForm.querySelector('input[type="email"]').value.trim();

    try {
      const result = await apiRequest('/api/newsletter', {
        method: 'POST',
        body: { email }
      });

      status.textContent = result.message;
      newsletterForm.reset();

    } catch (error) {
      showError(status, error);
    }
  });
}

// =====================================
// MENU MOBILE
// =====================================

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

// =====================================
// FORMULÁRIO DE CONTATO
// =====================================

const contactForm = document.querySelector('#formulario');

if (contactForm) {
  contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const notice = contactForm.querySelector('.notice');
    const data = new FormData(contactForm);
    const message = Object.fromEntries(data.entries());

    try {
      const result = await apiRequest('/api/contact', {
        method: 'POST',
        body: message
      });

      notice.textContent = result.message;
      contactForm.reset();

    } catch (error) {
      showError(notice, error);
    }
  });
}

// =====================================
// ABAS DE LOGIN E CADASTRO
// =====================================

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

    authTitle.textContent = mode === 'login'
      ? 'Que bom ter você de volta.'
      : 'Vamos criar sua conta.';

    authDescription.textContent = mode === 'login'
      ? 'Entre para acompanhar os pedidos de consulta.'
      : 'Preencha seus dados para acessar sua área do cliente.';
  });
});

// =====================================
// LOGIN
// =====================================

const loginForm = document.querySelector('#login-form');

if (loginForm) {
  const status = document.querySelector('#auth-status');

  if (sessionStorage.getItem(authTokenKey)) {
    apiRequest('/api/auth/me')
      .then(() => {
        window.location.replace('client.html');
      })
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) {
          clearAuth();
        } else {
          showError(status, error);
        }
      });
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const data = new FormData(loginForm);

    try {
      const result = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: data.get('email').toString().trim(),
          password: data.get('password').toString()
        }
      });

      saveAuth(result);
      window.location.href = 'client.html';

    } catch (error) {
      showError(status, error);
    }
  });
}

// =====================================
// CADASTRO
// =====================================

const registerForm = document.querySelector('#register-form');

if (registerForm) {
  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const data = new FormData(registerForm);

    const password = data.get('password').toString();
    const confirmation = data.get('confirm-password').toString();

    const status = document.querySelector('#auth-status');

    if (password !== confirmation) {
      status.textContent = 'As senhas não correspondem. Confira os dois campos.';
      return;
    }

    try {
      const result = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: data.get('name').toString().trim(),
          email: data.get('email').toString().trim(),
          password
        }
      });

      saveAuth(result);
      window.location.href = 'client.html';

    } catch (error) {
      showError(status, error);
    }
  });
}

// =====================================
// ÁREA DO CLIENTE
// =====================================

const clientPage = document.querySelector('#client-page');

if (clientPage) {
  const appointmentList = document.querySelector('#appointments-list');
  const token = sessionStorage.getItem(authTokenKey);

  if (!token) {
    window.location.replace('account.html');

  } else {
    (async () => {
      try {
        const { user } = await apiRequest('/api/auth/me');

        sessionStorage.setItem('pawlux-client-name', user.name);
        sessionStorage.setItem('pawlux-client-email', user.email);

        clientPage.hidden = false;

        document.querySelector('#client-name').textContent = user.name;
        document.querySelector('#client-email').textContent = user.email;
        document.querySelector('#client-sidebar-name').textContent = user.name;

        const appointments = await apiRequest('/api/appointments');

        if (appointments.length === 0) {
          const emptyState = document.createElement('p');

          emptyState.className = 'appointment-empty';
          emptyState.textContent = 'Nenhum pedido de horário registrado para esta conta.';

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

            date.textContent = `${new Date(`${appointment.date}T12:00:00`).toLocaleDateString('pt-BR')} · ${appointment.period}`;

            const status = document.createElement('small');

            status.textContent = 'Pedido recebido · aguardando confirmação da clínica';

            details.append(pet, summary, date, status);
            card.append(details);

            appointmentList.append(card);
          });
        }

      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          clearAuth();
          window.location.replace('account.html');
          return;
        }

        const notice = document.createElement('p');

        notice.className = 'appointment-empty';

        showError(notice, error);

        appointmentList.append(notice);
        clientPage.hidden = false;
      }
    })();

    document.querySelector('#logout-button').addEventListener('click', async () => {
      try {
        await apiRequest('/api/auth/logout', {
          method: 'POST'
        });

      } catch (error) {
        console.error('Não foi possível invalidar a sessão no servidor.', error);
      }

      clearAuth();
      window.location.replace('account.html');
    });
  }
}

// =====================================
// FORMULÁRIO DE AGENDAMENTO
// =====================================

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

  appointmentForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const data = new FormData(appointmentForm);
    const request = Object.fromEntries(data.entries());

    request.date = data.get('date').toString();

    const status = document.querySelector('#appointment-status');

    try {
      const result = await apiRequest('/api/appointments', {
        method: 'POST',
        body: request
      });

      appointmentForm.reset();
      dateInput.min = localToday;

      const accountNote = result.linkedToAccount
        ? ''
        : ' Este pedido não está associado a uma conta e não aparecerá na área do cliente.';

      status.textContent = `Pedido recebido pelo servidor e aguardando confirmação da clínica.${accountNote}`;

    } catch (error) {
      showError(status, error);
    }
  });
}