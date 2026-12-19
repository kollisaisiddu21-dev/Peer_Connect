import os
import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE_URL = os.environ.get("PEER_CONNECT_URL", "http://localhost:8080").rstrip("/")
REPORTER_USN = os.environ.get("TEST_REPORTER_USN", "")
REPORTER_PASS = os.environ.get("TEST_REPORTER_PASS", "")
ADMIN_EMAIL = os.environ.get("TEST_ADMIN_EMAIL", "")
ADMIN_PASS = os.environ.get("TEST_ADMIN_PASS", "")
OTHER_STUDENT_ID = os.environ.get("TEST_OTHER_STUDENT_ID", "")
OTHER_STUDENT_NAME = os.environ.get("TEST_OTHER_STUDENT_NAME", "")
OTHER_RESOURCE_ID = os.environ.get("TEST_OTHER_RESOURCE_ID", "")
OWN_RESOURCE_ID = os.environ.get("TEST_OWN_RESOURCE_ID", "")
REPORT_TITLE = os.environ.get("TEST_REPORT_TITLE", "")
CAPTURE_SCREENSHOTS = os.environ.get("CAPTURE_SCREENSHOTS", "0") == "1"

if not all([REPORTER_USN, REPORTER_PASS, ADMIN_EMAIL, ADMIN_PASS, OTHER_STUDENT_ID, OTHER_RESOURCE_ID, OWN_RESOURCE_ID]):
    raise SystemExit(
        "Missing required TEST_* environment variables for controlled reporting E2E test."
    )

SCREENSHOT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "Documentation", "screenshots", "reporting")
)
if CAPTURE_SCREENSHOTS:
    os.makedirs(SCREENSHOT_DIR, exist_ok=True)

options = webdriver.ChromeOptions()
options.add_argument("--window-size=1366,850")
if os.environ.get("HEADLESS", "1") == "1":
    options.add_argument("--headless=new")

driver = webdriver.Chrome(options=options)
wait = WebDriverWait(driver, 25)


def maybe_shot(filename: str, delay: float = 0.6) -> None:
    if not CAPTURE_SCREENSHOTS:
        return
    time.sleep(delay)
    driver.save_screenshot(os.path.join(SCREENSHOT_DIR, filename))


def login_via_ui(identifier: str, password: str) -> None:
    driver.get(f"{BASE_URL}/login.html")
    id_box = wait.until(EC.visibility_of_element_located((By.ID, "login-identifier")))
    pw_box = driver.find_element(By.ID, "login-password")
    id_box.clear()
    id_box.send_keys(identifier)
    pw_box.clear()
    pw_box.send_keys(password)
    submit_btn = driver.find_element(By.CSS_SELECTOR, "#login-form button[type='submit']")
    driver.execute_script("arguments[0].click();", submit_btn)
    wait.until(lambda d: "login.html" not in d.current_url)


try:
    print(f"Running Reporting E2E Selenium Tests against: {BASE_URL}")

    # Log in as controlled test student
    login_via_ui(REPORTER_USN, REPORTER_PASS)
    print("PASS: Test student logged in")

    # Test 1a: Resource Library reporting button visibility
    driver.get(f"{BASE_URL}/resources.html")
    other_report_btn = wait.until(
        EC.presence_of_element_located(
            (By.CSS_SELECTOR, f"[data-report-resource='{OTHER_RESOURCE_ID}']")
        )
    )
    assert other_report_btn.is_displayed(), "Report button should be visible on another student's resource"
    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", other_report_btn)
    maybe_shot("resource-report-button.png")

    own_report_btns = driver.find_elements(
        By.CSS_SELECTOR, f"[data-report-resource='{OWN_RESOURCE_ID}']"
    )
    assert len(own_report_btns) == 0, "Report button must NOT appear on own resource"
    print("PASS [Test 1a]: Resource Library Report button visible for other's resource and hidden for own resource")

    # Test 1b: Student Profile reporting button visibility
    driver.get(f"{BASE_URL}/profile.html?id={OTHER_STUDENT_ID}")
    prof_report_btn = wait.until(EC.visibility_of_element_located((By.ID, "report-student-btn")))
    assert prof_report_btn.is_displayed(), "Report Student button should be visible on another student's profile"
    maybe_shot("student-report-button.png")

    driver.get(f"{BASE_URL}/profile.html")
    wait.until(EC.visibility_of_element_located((By.ID, "open-edit-profile-btn")))
    own_prof_report_btns = driver.find_elements(By.ID, "report-student-btn")
    assert len(own_prof_report_btns) == 0, "Report Student button must NOT appear on own profile"
    print("PASS [Test 1b]: Profile Report Student button visible on other profile and hidden on own profile")

    # Test 1c: Peer Details modal reporting button visibility + Student Report submission
    driver.get(f"{BASE_URL}/peer-connect.html")
    view_btn = wait.until(
        EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-view-peer='{OTHER_STUDENT_ID}']")
        )
    )
    driver.execute_script("arguments[0].click();", view_btn)
    peer_report_btn = wait.until(
        EC.visibility_of_element_located((By.ID, "peer-modal-report-btn"))
    )
    assert peer_report_btn.is_displayed(), "Report Student button should be visible in Peer Details modal"
    maybe_shot("peer-details-report-button.png")
    print("PASS [Test 1c]: Peer Details modal Report Student button visible")

    # Test 2a: Submit Student Report via Peer Details modal
    driver.execute_script("arguments[0].click();", peer_report_btn)
    reason_select = wait.until(EC.visibility_of_element_located((By.ID, "pp-report-reason")))
    Select(reason_select).select_by_value("Other")
    details_box = driver.find_element(By.ID, "pp-report-details")
    details_box.send_keys("Controlled student report verification test")
    submit_report_btn = driver.find_element(By.ID, "pp-report-submit")
    driver.execute_script("arguments[0].click();", submit_report_btn)
    wait.until(lambda d: "Report submitted for administrator review." in d.page_source)
    print("PASS [Test 2a]: Student report submitted via modal and confirmation toast displayed")

    # Test 2b: Submit Resource Report via Resource Library modal
    driver.get(f"{BASE_URL}/resources.html")
    report_btn = wait.until(
        EC.element_to_be_clickable(
            (By.CSS_SELECTOR, f"[data-report-resource='{OTHER_RESOURCE_ID}']")
        )
    )
    driver.execute_script("arguments[0].click();", report_btn)

    reason_select = wait.until(EC.visibility_of_element_located((By.ID, "pp-report-reason")))
    Select(reason_select).select_by_value("Inappropriate content")
    details_box = driver.find_element(By.ID, "pp-report-details")
    details_box.send_keys("Controlled resource report verification test")
    maybe_shot("resource-report-modal.png")

    submit_report_btn = driver.find_element(By.ID, "pp-report-submit")
    driver.execute_script("arguments[0].click();", submit_report_btn)
    wait.until(lambda d: "Report submitted for administrator review." in d.page_source)
    print("PASS [Test 2b]: Resource report submitted via modal and confirmation toast displayed")

    # Test 2c: Clear session & verify both reports in Admin Reports interface
    driver.delete_all_cookies()
    login_via_ui(ADMIN_EMAIL, ADMIN_PASS)
    wait.until(lambda d: "admin.html" in d.current_url)

    reports_tab = wait.until(
        EC.element_to_be_clickable((By.CSS_SELECTOR, "[data-admin-tab='reports']"))
    )
    driver.execute_script("arguments[0].click();", reports_tab)

    expected_res = REPORT_TITLE if REPORT_TITLE else "Inappropriate content"
    expected_stu = OTHER_STUDENT_NAME if OTHER_STUDENT_NAME else "Other"
    wait.until(lambda d: expected_res in d.page_source and expected_stu in d.page_source)
    maybe_shot("admin-reports-dashboard.png", delay=0.8)

    details_btn = wait.until(
        EC.element_to_be_clickable((By.CSS_SELECTOR, "[data-view-report]"))
    )
    driver.execute_script("arguments[0].click();", details_btn)
    wait.until(lambda d: "Report #" in d.page_source)
    maybe_shot("admin-report-details.png", delay=0.5)
    print("PASS [Test 2c]: Both resource and student reports visible in Admin Reports interface & details verified")
    print("ALL REPORTING SELENIUM TESTS PASSED.")
finally:
    driver.quit()
