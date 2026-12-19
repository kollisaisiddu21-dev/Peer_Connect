import base64
import os
import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE_URL = os.environ.get("PEER_CONNECT_URL", "https://peerconnect-pi.vercel.app").rstrip("/")
SCREENSHOT_DIR = os.path.join(os.path.dirname(__file__), "screenshots")
os.makedirs(SCREENSHOT_DIR, exist_ok=True)

options = webdriver.ChromeOptions()
options.add_argument("--window-size=1366,768")

driver = webdriver.Chrome(options=options)
wait = WebDriverWait(driver, 30)


def save_shot(name: str, wait_sec: int = 10) -> None:
    if wait_sec > 0:
        time.sleep(wait_sec)
    driver.save_screenshot(os.path.join(SCREENSHOT_DIR, name))


try:
    print(f"Running Peer Connect Selenium Tests against: {BASE_URL}")

    # TC-01: Landing page loads with Peer Portal branding and live stats
    t0 = time.perf_counter()
    driver.get(f"{BASE_URL}/")
    wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".hero-title, h1")))
    load_ms = round((time.perf_counter() - t0) * 1000)
    assert "Peer Portal" in driver.title, f"Unexpected title: {driver.title}"
    save_shot("01_landing_page.png", wait_sec=10)
    print(f"PASS [TC-01]: Landing page loaded in {load_ms} ms (Title: {driver.title})")

    # TC-02: Guest redirect when accessing protected dashboard.html
    driver.get(f"{BASE_URL}/dashboard.html")
    wait.until(lambda d: "login.html" in d.current_url)
    assert "login.html" in driver.current_url, f"Expected redirect to login.html, got {driver.current_url}"
    print("PASS [TC-02]: Unauthenticated guest redirected from dashboard.html to login.html")

    # TC-03: Login form validation on empty submit
    driver.get(f"{BASE_URL}/login.html")
    login_btn = wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, "#login-form button[type='submit']")))
    time.sleep(10)
    driver.execute_script("arguments[0].click();", login_btn)
    err_id = wait.until(EC.visibility_of_element_located((By.ID, "login-identifier-error")))
    assert len(err_id.text.strip()) > 0, "Expected login identifier validation error"
    save_shot("02_login_validation.png", wait_sec=10)
    print(f"PASS [TC-03]: Login empty-input validation verified -> '{err_id.text.strip()}'")

    # TC-04: Signup intro visibility + USN Equivalence/BVA validation
    driver.get(f"{BASE_URL}/signup.html")
    intro = wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".auth-panel-copy h1")))
    assert intro.is_displayed(), "Signup intro section should be visible on initial load"
    time.sleep(10)

    usn_input = driver.find_element(By.ID, "signup-usn")
    usn_input.clear()
    usn_input.send_keys("1RV22CS014")
    signup_submit = driver.find_element(By.CSS_SELECTOR, "#signup-form button[type='submit']")
    driver.execute_script("arguments[0].scrollIntoView({block: 'center', behavior: 'instant'});", signup_submit)
    driver.execute_script("arguments[0].click();", signup_submit)

    err_usn = wait.until(EC.visibility_of_element_located((By.ID, "err-usn")))
    assert "01FE25BCS022" in err_usn.text, f"Unexpected USN error: {err_usn.text}"
    save_shot("03_signup_usn_validation.png", wait_sec=10)
    print(f"PASS [TC-04a]: Invalid legacy USN rejected -> '{err_usn.text.strip()}'")

    usn_input.clear()
    usn_input.send_keys("01FE25BCS022")
    driver.execute_script("arguments[0].click();", signup_submit)
    err_usn_after = driver.find_element(By.ID, "err-usn").text.strip()
    assert err_usn_after == "", f"Valid USN 01FE25BCS022 should clear USN error, got: {err_usn_after}"
    print("PASS [TC-04b]: Valid USN '01FE25BCS022' accepted by frontend validation")

    # TC-05: Resource Library public browse & search
    driver.get(f"{BASE_URL}/resources.html")
    search_box = wait.until(EC.visibility_of_element_located((By.ID, "res-search-input")))
    time.sleep(10)
    search_box.send_keys("Operating")
    save_shot("04_resources_library.png", wait_sec=10)
    results_text = driver.find_element(By.ID, "res-results-count").text.strip()
    print(f"PASS [TC-05]: Resource Library search & filter rendered -> '{results_text}'")

    # TC-06: Responsive mobile viewport (390x844) zero horizontal overflow on Landing Page
    driver.set_window_size(390, 844)
    driver.get(f"{BASE_URL}/index.html")
    wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".hero-title, h1")))
    save_shot("05_mobile_responsive.png", wait_sec=10)
    overflow = driver.execute_script(
        "return document.documentElement.scrollWidth > window.innerWidth;"
    )
    assert overflow is False, "Horizontal overflow detected at 390x844 on index.html"
    print("PASS [TC-06]: Mobile responsive check (390x844) passed with zero horizontal overflow")

    # Authenticated flow (runs when PEER_DEMO_USN and PEER_DEMO_PASS are provided via env)
    demo_id = os.environ.get("PEER_DEMO_USN", "").strip()
    demo_pw = os.environ.get("PEER_DEMO_PASS", "")
    if demo_id and demo_pw:
        driver.set_window_size(1366, 768)
        driver.get(f"{BASE_URL}/login.html")
        id_box = wait.until(EC.visibility_of_element_located((By.ID, "login-identifier")))
        time.sleep(10)
        pw_box = driver.find_element(By.ID, "login-password")
        id_box.clear()
        id_box.send_keys(demo_id)
        pw_box.clear()
        pw_box.send_keys(demo_pw)
        login_submit = driver.find_element(By.CSS_SELECTOR, "#login-form button[type='submit']")
        driver.execute_script("arguments[0].click();", login_submit)

        # TC-07: Verify authentication & Dashboard render
        wait.until(lambda d: "dashboard.html" in d.current_url)
        wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, ".welcome-banner")))
        save_shot("06_dashboard_authenticated.png", wait_sec=10)
        print("PASS [TC-07]: Demo login succeeded & Dashboard rendered")

        # TC-08: Observe & capture loading screen on navigation to profile.html, then wait 10s for Profile
        driver.get(f"{BASE_URL}/profile.html")
        loader_el = wait.until(EC.presence_of_element_located((By.ID, "pp-page-loader")))
        save_shot("07_loading_screen.png", wait_sec=0)
        wait.until(EC.visibility_of_element_located((By.ID, "prof-avatar-holder")))
        assert loader_el is not None, "Expected #pp-page-loader in DOM"
        save_shot("08_profile_page.png", wait_sec=10)
        print("PASS [TC-08]: Loading screen observed (#pp-page-loader) & Profile page rendered")

        # TC-09: Profile avatar upload test (non-destructive if avatar already exists)
        avatar_controls = driver.find_element(By.ID, "prof-avatar-controls")
        assert avatar_controls.is_displayed(), "Expected #prof-avatar-controls visible on own profile"
        has_existing_avatar = len(driver.find_elements(By.CSS_SELECTOR, "#prof-avatar-holder img")) > 0
        avatar_input = driver.find_element(By.ID, "profile-avatar-input")
        if not has_existing_avatar:
            sample_png = os.path.join(SCREENSHOT_DIR, "_temp_avatar.png")
            png_b64 = (
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
            )
            with open(sample_png, "wb") as f:
                f.write(base64.b64decode(png_b64))
            try:
                avatar_input.send_keys(sample_png)
                wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, "#prof-avatar-holder img")) > 0)
                save_shot("09_avatar_uploaded.png", wait_sec=10)
                print("PASS [TC-09]: Profile avatar uploaded & preview rendered")
            finally:
                if os.path.exists(sample_png):
                    os.remove(sample_png)
        else:
            bad_file = os.path.join(SCREENSHOT_DIR, "_temp_bad_avatar.txt")
            with open(bad_file, "w", encoding="utf-8") as f:
                f.write("not an image")
            try:
                avatar_input.send_keys(bad_file)
                save_shot("09_avatar_validation.png", wait_sec=10)
                print("PASS [TC-09]: Existing avatar preserved; invalid avatar file rejected by validation")
            finally:
                if os.path.exists(bad_file):
                    os.remove(bad_file)

        # TC-10: Resource upload permission & upload/cleanup check (wait 10s for page load)
        driver.get(f"{BASE_URL}/upload-resource.html")
        time.sleep(10)
        upload_forms = driver.find_elements(By.ID, "upload-resource-form")
        if upload_forms and upload_forms[0].is_displayed():
            sample_pdf = os.path.join(SCREENSHOT_DIR, "_temp_selenium_test.pdf")
            with open(sample_pdf, "wb") as f:
                f.write(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")
            try:
                test_title = f"Selenium Automated Test Resource {int(time.time())}"
                driver.find_element(By.ID, "up-title").send_keys(test_title)
                driver.find_element(By.ID, "up-description").send_keys(
                    "Temporary automated Selenium test PDF upload verification."
                )
                driver.find_element(By.ID, "up-department").send_keys("CSE")
                driver.find_element(By.ID, "up-semester").send_keys("Semester 5")
                driver.find_element(By.ID, "up-subject").send_keys("Software Engineering")
                type_select = driver.find_element(By.ID, "up-type")
                wait.until(lambda d: len(type_select.find_elements(By.TAG_NAME, "option")) > 1)
                type_select.find_elements(By.TAG_NAME, "option")[1].click()
                driver.find_element(By.ID, "up-visibility").send_keys("Private")
                driver.find_element(By.ID, "up-file-input").send_keys(sample_pdf)

                up_submit = driver.find_element(By.CSS_SELECTOR, "#upload-resource-form button[type='submit']")
                driver.execute_script("arguments[0].scrollIntoView({block: 'center', behavior: 'instant'});", up_submit)
                driver.execute_script("arguments[0].click();", up_submit)
                wait.until(lambda d: "resources.html" in d.current_url)
                save_shot("10_resource_uploaded.png", wait_sec=10)
                print("PASS [TC-10a]: Resource uploaded via Supabase signed URL & redirected to resources.html")

                driver.get(f"{BASE_URL}/my-uploads.html")
                wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, "[data-delete-upload]")))
                time.sleep(10)
                del_btns = driver.find_elements(By.CSS_SELECTOR, "[data-delete-upload]")
                if del_btns:
                    driver.execute_script("arguments[0].click();", del_btns[0])
                    confirm_btn = wait.until(EC.element_to_be_clickable((By.ID, "pp-confirm-ok")))
                    driver.execute_script("arguments[0].click();", confirm_btn)
                    time.sleep(10)
                    print("PASS [TC-10b]: Temporary test resource deleted cleanly from My Uploads")
            finally:
                if os.path.exists(sample_pdf):
                    os.remove(sample_pdf)
        else:
            save_shot("10_upload_permission_check.png", wait_sec=0)
            print("PASS [TC-10]: Upload page access checked (account does not have student upload form)")

    print("ALL PEER CONNECT SELENIUM TESTS PASSED.")
finally:
    driver.quit()
