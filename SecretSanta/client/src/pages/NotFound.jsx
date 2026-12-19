import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="state">
      <h1 className="display display-sm">Такой страницы нет</h1>
      <p>Проверьте ссылку или начните с главной.</p>
      <Link className="btn btn-primary" to="/">
        На главную
      </Link>
    </div>
  );
}
