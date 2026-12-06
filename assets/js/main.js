/**
* Template Name: SnapFolio
* Template URL: https://bootstrapmade.com/snapfolio-bootstrap-portfolio-template/
* Updated: Jul 21 2025 with Bootstrap v5.3.7
* Author: BootstrapMade.com
* License: https://bootstrapmade.com/license/
*/

(function() {
  "use strict";

  const header = document.querySelector('#header');
  const headerToggleBtn = document.querySelector('.header-toggle');

  function headerToggle() {
    if (!header || !headerToggleBtn) return;

    const isOpen = header.classList.toggle('header-show');
    headerToggleBtn.classList.toggle('bi-list', !isOpen);
    headerToggleBtn.classList.toggle('bi-x', isOpen);
    headerToggleBtn.setAttribute('aria-expanded', String(isOpen));
    headerToggleBtn.setAttribute('aria-label', isOpen ? 'Закрыть меню' : 'Открыть меню');
  }

  if (headerToggleBtn) {
    headerToggleBtn.addEventListener('click', headerToggle);
    const mobileMenu = matchMedia('(width < 1200px)');
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && mobileMenu.matches && header.classList.contains('header-show')) {
        headerToggle();
        headerToggleBtn.focus();
      }
    });
    mobileMenu.addEventListener('change', () => {
      if (header.classList.contains('header-show')) headerToggle();
    });
  }

  document.querySelectorAll('#navmenu a').forEach((navLink) => {
    navLink.addEventListener('click', () => {
      if (header && header.classList.contains('header-show')) {
        headerToggle();
      }
    });
  });

  const scrollTop = document.querySelector('.scroll-top');

  function toggleScrollTop() {
    if (scrollTop) {
      scrollTop.classList.toggle('active', window.scrollY > 100);
    }
  }

  if (scrollTop) {
    scrollTop.addEventListener('click', (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const copyEmailButton = document.querySelector('.copy-email');

  if (copyEmailButton) {
    const email = copyEmailButton.dataset.email;
    const emailValue = copyEmailButton.querySelector('.email-value');
    let resetTimer;
    copyEmailButton.addEventListener('click', async () => {

      try {
        await navigator.clipboard.writeText(email);
        emailValue.textContent = 'Скопировано в буфер обмена';
      } catch (error) {
        const textArea = document.createElement('textarea');
        textArea.value = email;
        textArea.setAttribute('readonly', '');
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        const copied = document.execCommand('copy');
        textArea.remove();
        emailValue.textContent = copied ? 'Скопировано в буфер обмена' : email;
      }

      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        emailValue.textContent = email;
      }, 2000);
    });
  }

  const navmenuLinks = document.querySelectorAll('.navmenu a');

  function navmenuScrollspy() {
    navmenuLinks.forEach((navLink) => {
      if (!navLink.hash) return;

      const section = document.querySelector(navLink.hash);
      if (!section) return;

      const position = window.scrollY + 200;
      const isCurrent = position >= section.offsetTop && position <= section.offsetTop + section.offsetHeight;
      navLink.classList.toggle('active', isCurrent);
    });
  }

  window.addEventListener('load', () => {
    toggleScrollTop();
    navmenuScrollspy();
  });

  document.addEventListener('scroll', () => {
    toggleScrollTop();
    navmenuScrollspy();
  });
})();
