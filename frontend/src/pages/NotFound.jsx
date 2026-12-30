
import { Link } from "react-router-dom";

const NotFound = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white px-6">
      <div className="text-center max-w-lg">

        <h1 className="text-9xl font-extrabold text-blue-500 tracking-wider">
          404
        </h1>

        <h2 className="text-3xl font-bold mt-4">
          Page Not Found
        </h2>

        <p className="text-gray-400 mt-4 text-lg">
          Oops! The page you're looking for doesn't exist,
          has been moved, or is temporarily unavailable.
        </p>

        <div className="mt-8 flex justify-center gap-4">
          <Link
            to="/"
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded-lg font-semibold transition duration-300"
          >
            Go Home
          </Link>

          <button
            onClick={() => window.history.back()}
            className="px-6 py-3 border border-gray-600 hover:bg-gray-800 rounded-lg font-semibold transition duration-300"
          >
            Go Back
          </button>
        </div>

        <p className="text-gray-600 text-sm mt-12">
          Error Code: 404 | Lost in the digital world?
        </p>

      </div>
    </div>
  );
};

export default NotFound;
